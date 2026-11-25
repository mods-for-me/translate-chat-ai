'use strict';

const {
  TRANSLATION_TASK_TIMEOUT_MS,
  TRANSLATION_TASK_TIMEOUT_CODE,
  createTaskTimeoutError,
  createCancelledError,
  getRemainingTime,
  assertActiveControl,
  isCancelledError
} = require('../utils/request-timeout');

class ChatQueueManager {
  constructor({
    timeoutMs = TRANSLATION_TASK_TIMEOUT_MS,
    now = Date.now,
    setTimeout = globalThis.setTimeout,
    clearTimeout = globalThis.clearTimeout,
    onError = () => {}
  } = {}) {
    this.timeoutMs = Number.isFinite(timeoutMs) && timeoutMs >= 0
      ? timeoutMs
      : TRANSLATION_TASK_TIMEOUT_MS;
    this.now = now;
    this.setTimer = setTimeout;
    this.clearTimer = clearTimeout;
    this.onError = onError;
    this._lanes = { receive: new Map(), send: new Map() };
    this._disposed = false;
    this._cancelDepth = 0;
    this._deferredLanes = new Set();
    this._drainingDeferred = false;
    this._echoWaits = new Map();
    this._expiredEchoSignatures = new Set();
    this._disposeCallbacks = [];
    this._disposeFinishing = false;
    this._disposeComplete = false;
  }

  _getLane(direction, channelKey) {
    const lanes = this._lanes[direction];
    let lane = lanes.get(channelKey);
    if (!lane) {
      lane = { direction, channelKey, jobs: [], echoWaits: [], flushing: false, echoFlushing: false, flushDeferred: false };
      lanes.set(channelKey, lane);
    }
    return lane;
  }

  enqueue(direction, channelKey, task) {
    if (this._disposed) return null;
    const lanes = this._lanes[direction];
    if (!lanes) throw new TypeError('Invalid chat queue direction');
    if (!task || typeof task.run !== 'function') {
      throw new TypeError('A chat task function is required');
    }

    const lane = this._getLane(direction, channelKey);
    const job = {
      lane,
      task,
      startedAt: null,
      deadlineAt: null,
      status: 'pending',
      started: false,
      settled: false,
      controller: new AbortController(),
      timer: null,
      success: false,
      result: null,
      error: null,
      meta: task.meta || {},
      originalAttempted: false,
      admitting: true,
      admissionFailed: false
    };
    job.control = {
      signal: job.controller.signal,
      timeoutMs: this.timeoutMs,
      timeoutCode: TRANSLATION_TASK_TIMEOUT_CODE,
      now: this.now,
      setTimeout: this.setTimer,
      clearTimeout: this.clearTimer,
      isCurrent: () => this._isJobCurrent(job)
    };
    lane.jobs.push(job);
    if (direction === 'receive') {
      // The first original must be delivered before starting its API request.
      this._flush(lane);
      if (!job.admissionFailed) this._startJob(job);
    }
    this._flush(lane);
    job.admitting = false;
    return job.admissionFailed ? null : true;
  }

  registerEchoWait(channelKey, { routeKey, message, deadlineAt, onOriginal, onEcho } = {}) {
    if (this._disposed || typeof routeKey !== 'string' || !routeKey || typeof message !== 'string' ||
        !Number.isFinite(deadlineAt) || typeof onEcho !== 'function') return null;
    const signature = JSON.stringify([routeKey, message]);
    if (this._expiredEchoSignatures.has(signature)) return null;
    const lane = this._getLane('send', channelKey);
    const token = Symbol('chat echo');
    const wait = {
      token, lane, signature, routeKey, message, deadlineAt, onOriginal, onEcho,
      confirmed: false, cancelled: false, state: 'provisional', timer: null, hasPacket: false,
      packetData: null, originalAttempted: false, acceptFrame: null
    };
    this._echoWaits.set(token, wait);
    lane.echoWaits.push(wait);
    return token;
  }

  confirmEchoWait(token) {
    const wait = this._echoWaits.get(token);
    if (!wait || wait.confirmed || wait.state === 'cancelled') return false;
    wait.confirmed = true;
    if (wait.hasPacket) {
      wait.state = 'ready';
    } else if (this._expiredEchoSignatures.has(wait.signature) || wait.deadlineAt <= this.now()) {
      this._expireEchoWait(wait);
      return true;
    } else {
      wait.state = 'waiting';
      wait.timer = this.setTimer(() => this._expireEchoWait(wait), wait.deadlineAt - this.now());
    }
    this._flushEcho(wait.lane);
    return true;
  }

  cancelEchoWait(token) {
    const wait = this._echoWaits.get(token);
    if (!wait) return false;
    this._stopEchoTimer(wait);
    wait.cancelled = true;
    wait.state = 'cancelled';
    this._flushEcho(wait.lane);
    return true;
  }

  acceptEcho(routeKey, message, packetData) {
    if (this._disposed) return false;
    // Enforce the absolute deadline even when the timer callback is delayed.
    for (const wait of [...this._echoWaits.values()]) {
      if (wait.confirmed && wait.state === 'waiting' && wait.deadlineAt <= this.now()) this._expireEchoWait(wait);
    }
    const signature = JSON.stringify([routeKey, message]);
    if (this._expiredEchoSignatures.has(signature)) return false;
    const wait = [...this._echoWaits.values()].find(item => item.signature === signature &&
      !item.hasPacket && (item.state === 'waiting' || item.state === 'provisional'));
    if (!wait || wait.deadlineAt <= this.now()) return false;
    wait.hasPacket = true;
    wait.packetData = packetData;
    this._stopEchoTimer(wait);
    if (wait.confirmed) wait.state = 'ready';
    const frame = { nativeFallback: false };
    wait.acceptFrame = frame;
    this._flushEcho(wait.lane);
    wait.acceptFrame = null;
    return !frame.nativeFallback;
  }

  clearEchoWaits({ release = false } = {}) {
    const batches = [];
    for (const lane of this._lanes.send.values()) {
      const waits = lane.echoWaits.splice(0);
      for (const wait of waits) {
        this._stopEchoTimer(wait);
        this._echoWaits.delete(wait.token);
        wait.state = 'released';
      }
      batches.push({ lane, waits });
    }
    this._expiredEchoSignatures.clear();
    this._cancelDepth++;
    try {
      if (release) {
        for (const { waits } of batches) {
          for (const wait of waits) this._deliverEcho(wait, wait.confirmed && !wait.cancelled);
        }
      }
    } finally {
      this._cancelDepth--;
      for (const { lane } of batches) this._flush(lane);
      this._drainDeferredLanes();
    }
  }

  cancelWhere(predicate, reason) {
    const counts = { receive: 0, send: 0 };
    const jobs = [];
    for (const lanes of Object.values(this._lanes)) {
      for (const lane of lanes.values()) {
        for (const job of lane.jobs) jobs.push(job);
      }
    }

    this._cancelDepth++;
    try {
      for (const job of jobs) {
        if (job.status !== 'pending' && job.status !== 'ready') continue;
        const lane = job.lane;
        let matches;
        try {
          matches = predicate(lane.direction, lane.channelKey, job.task);
        } catch (error) {
          this._reportError(error);
          continue;
        }
        if (matches && this._cancelJob(job, reason)) counts[lane.direction]++;
      }
    } finally {
      this._cancelDepth--;
      this._drainDeferredLanes();
    }
    return counts;
  }

  cancelAll(reason) {
    return this.cancelWhere(() => true, reason);
  }

  dispose(onReleased) {
    if (typeof onReleased === 'function') {
      if (this._disposeComplete) this._call(onReleased);
      else this._disposeCallbacks.push(onReleased);
    }
    this._disposed = true;
    for (const wait of this._echoWaits.values()) this._stopEchoTimer(wait);
    this._cancelDepth++;
    try {
      return this.cancelAll(createCancelledError('Translation queue disposed'));
    } finally {
      this._cancelDepth--;
      this._drainDeferredLanes();
      this._finishDispose();
    }
  }

  _finishDispose() {
    if (!this._disposed || this._disposeComplete || this._disposeFinishing ||
        this._cancelDepth || this._drainingDeferred || this._hasActiveFlush()) return;
    this._disposeFinishing = true;
    try {
      // A display callback may dispose the queue. Its current packet must finish
      // before releasing successors or invalidating the hook's replay session.
      this.clearEchoWaits({ release: true });
      for (const lanes of Object.values(this._lanes)) {
        for (const lane of [...lanes.values()]) this._flush(lane);
      }
      this._drainDeferredLanes();
      if (this._hasActiveFlush()) return;
      this._disposeComplete = true;
      const callbacks = this._disposeCallbacks.splice(0);
      for (const callback of callbacks) this._call(callback);
    } finally {
      this._disposeFinishing = false;
    }
  }

  _hasActiveFlush() {
    for (const lanes of Object.values(this._lanes)) {
      for (const lane of lanes.values()) {
        if (lane.flushing || lane.echoFlushing || lane.flushDeferred) return true;
      }
    }
    return false;
  }

  _isLaneCurrent(lane) {
    return !!lane && this._lanes[lane.direction].get(lane.channelKey) === lane;
  }

  _isJobCurrent(job) {
    return !this._disposed && job.status === 'pending' &&
      !job.settled && this._isLaneCurrent(job.lane);
  }

  _startJob(job) {
    if (job.started || !this._isJobCurrent(job)) return;
    job.startedAt = this.now();
    job.deadlineAt = job.startedAt + this.timeoutMs;
    job.control.deadlineAt = job.deadlineAt;
    const remainingTime = getRemainingTime(job.control, this.timeoutMs);
    if (remainingTime <= 0) {
      this._timeoutJob(job);
      return;
    }
    job.timer = this.setTimer(() => this._timeoutJob(job), remainingTime);

    let result;
    try {
      assertActiveControl(job.control);
      job.started = true;
      result = job.task.run(job.control);
    } catch (error) {
      this._settleJob(job, false, error);
      return;
    }
    Promise.resolve(result).then(
      value => this._settleJob(job, true, value),
      error => this._settleJob(job, false, error)
    );
  }

  _timeoutJob(job) {
    this._settleJob(job, false, createTaskTimeoutError(this.timeoutMs));
  }

  _closeJob(job, error) {
    // Invalidate before abort listeners or late promises can settle the job again.
    job.settled = true;
    if (job.timer !== null) this.clearTimer(job.timer);
    job.timer = null;
    if (error) {
      job.control.error = error;
      job.controller.abort(error);
    }
  }

  _settleJob(job, success, value) {
    if (!this._isJobCurrent(job)) return;
    if (!success && isCancelledError(value)) {
      this._cancelJob(job, value);
      return;
    }
    if (getRemainingTime(job.control, this.timeoutMs) <= 0) {
      success = false;
      value = createTaskTimeoutError(this.timeoutMs);
    }
    const lane = job.lane;
    this._closeJob(job, success ? null : value);
    if (job.status !== 'pending' || !this._isLaneCurrent(lane)) return;

    job.status = 'ready';
    job.success = success;
    job.result = success ? value : null;
    job.error = success ? null : value;
    this._flush(lane);
  }

  _cancelJob(job, reason) {
    if (job.status !== 'pending' && job.status !== 'ready') return false;
    const lane = job.lane;
    const task = job.task;
    const error = reason instanceof Error
      ? reason
      : createCancelledError(reason == null ? undefined : String(reason));
    job.status = 'cancelled';
    this._cancelDepth++;
    try {
      if (!job.settled) this._closeJob(job, error);
      // Abort immediately, but retain the original's FIFO display position.
      job.result = null;
      job.success = false;
      this._call(task.onCancel, error);
    } finally {
      this._cancelDepth--;
      this._flush(lane);
      this._drainDeferredLanes();
    }
    return true;
  }

  _flush(lane) {
    if (!this._isLaneCurrent(lane)) return;
    if (lane.flushDeferred) return;
    if (this._cancelDepth) {
      this._deferredLanes.add(lane);
      return;
    }
    if (lane.flushing) return;
    lane.flushing = true;
    try {
      while (this._isLaneCurrent(lane) && lane.jobs.length) {
        const job = lane.jobs[0];
        if (lane.direction === 'receive' && !job.originalAttempted &&
            (job.status !== 'pending' || lane.jobs.length === 1)) {
          const originalError = this._showJobOriginal(job);
          if (originalError && job.admitting && !job.started) {
            job.admissionFailed = true;
            this._deferFlush(lane);
            if (!job.settled) this._closeJob(job, originalError);
            const index = lane.jobs.indexOf(job);
            if (index !== -1) lane.jobs.splice(index, 1);
            job.status = 'cancelled';
            this._releaseJob(job);
            break;
          }
          if (!this._isLaneCurrent(lane) || lane.jobs[0] !== job) continue;
          if (originalError && job.status === 'pending') {
            this._cancelJob(job, originalError);
            continue;
          }
        }
        if (job.status === 'cancelled') {
          lane.jobs.shift();
          this._releaseJob(job);
          continue;
        }
        if (job.status === 'ready') {
          lane.jobs.shift();
          job.status = 'committed';
          const { task, success, result, error, meta } = job;
          const timing = Object.freeze({ deadlineAt: job.deadlineAt });
          this._releaseJob(job);
          this._call(success ? task.onSuccess : task.onFailure, success ? result : error, meta, timing);
          continue;
        }
        if (lane.direction === 'send' && !job.started) {
          this._startJob(job);
          if (job.status !== 'pending') continue;
        }
        break;
      }
    } finally {
      lane.flushing = false;
    }
    this._flushEcho(lane);
    this._deleteEmptyLane(lane);
    this._finishDispose();
  }

  _showJobOriginal(job) {
    job.originalAttempted = true;
    return this._callDisplay(job.task.onOriginal, 'Original chat message could not be delivered');
  }

  _callDisplay(callback, message, ...args) {
    if (typeof callback !== 'function') return null;
    try {
      if (callback(...args) === false) throw new Error(message);
      return null;
    } catch (error) {
      this._reportError(error);
      return error;
    }
  }

  _deferFlush(lane) {
    if (lane.flushDeferred) return;
    lane.flushDeferred = true;
    Promise.resolve().then(() => {
      lane.flushDeferred = false;
      this._flush(lane);
      this._finishDispose();
    });
  }

  _stopEchoTimer(wait) {
    if (wait.timer !== null) this.clearTimer(wait.timer);
    wait.timer = null;
  }

  _expireEchoWait(wait) {
    if (!this._echoWaits.has(wait.token) || !wait.confirmed || wait.hasPacket || wait.state === 'cancelled') return;
    this._expiredEchoSignatures.add(wait.signature);
    const lanes = new Set();
    for (const item of this._echoWaits.values()) {
      if (item.signature !== wait.signature || item.hasPacket || item.state === 'cancelled') continue;
      this._stopEchoTimer(item);
      if (item.confirmed) item.state = 'expired';
      lanes.add(item.lane);
    }
    for (const lane of lanes) this._flushEcho(lane);
  }

  _deliverEcho(wait, showOriginal) {
    if (showOriginal && !wait.originalAttempted) {
      wait.originalAttempted = true;
      this._callDisplay(wait.onOriginal, 'Outgoing original hint could not be displayed');
    }
    if (!wait.hasPacket) return false;
    const error = this._callDisplay(wait.onEcho, 'Captured chat echo could not be delivered', wait.packetData);
    if (error && wait.acceptFrame) {
      wait.acceptFrame.nativeFallback = true;
      this._deferFlush(wait.lane);
      return true;
    }
    return false;
  }

  _flushEcho(lane) {
    if (!this._isLaneCurrent(lane) || lane.flushDeferred || lane.echoFlushing) return;
    if (this._cancelDepth) {
      this._deferredLanes.add(lane);
      return;
    }
    lane.echoFlushing = true;
    try {
      while (this._isLaneCurrent(lane) && lane.echoWaits.length) {
        const wait = lane.echoWaits[0];
        if (wait.state !== 'ready' && wait.state !== 'expired' && wait.state !== 'cancelled') break;
        lane.echoWaits.shift();
        this._echoWaits.delete(wait.token);
        this._stopEchoTimer(wait);
        const showOriginal = wait.state !== 'cancelled';
        wait.state = 'released';
        if (this._deliverEcho(wait, showOriginal)) break;
      }
    } finally {
      lane.echoFlushing = false;
    }
    this._deleteEmptyLane(lane);
    this._finishDispose();
  }

  _deleteEmptyLane(lane) {
    if (this._isLaneCurrent(lane) && !lane.jobs.length && !lane.echoWaits.length &&
        !lane.flushing && !lane.echoFlushing && !lane.flushDeferred) {
      this._lanes[lane.direction].delete(lane.channelKey);
    }
  }

  _releaseJob(job) {
    job.task = null;
    job.control = null;
    job.controller = null;
    job.success = false;
    job.result = null;
    job.error = null;
    job.meta = null;
    job.lane = null;
  }

  _drainDeferredLanes() {
    if (this._cancelDepth || this._drainingDeferred) return;
    this._drainingDeferred = true;
    try {
      while (this._deferredLanes.size) {
        const lanes = [...this._deferredLanes];
        this._deferredLanes.clear();
        for (const lane of lanes) this._flush(lane);
      }
    } finally {
      this._drainingDeferred = false;
    }
    this._finishDispose();
  }

  _call(callback, ...args) {
    if (typeof callback !== 'function') return;
    try {
      callback(...args);
    } catch (error) {
      this._reportError(error);
    }
  }

  _reportError(error) {
    try {
      this.onError(error);
    } catch (_) {
      // Error reporting must not block another chat message.
    }
  }
}

module.exports = { ChatQueueManager };
