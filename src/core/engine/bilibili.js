'use strict';

const { translateChat } = require('./ai-engine');

function parseContent(value) {
    if (typeof value !== 'string') throw new Error('Invalid Index translation response');
    const endOfThinking = value.indexOf('</think>');
    if (endOfThinking !== -1) value = value.slice(endOfThinking + '</think>'.length);
    if (!value.trim() || /<\/?think\b/i.test(value)) throw new Error('Invalid Index translation response');
    return value;
}

module.exports = {
    providerId: 'bilibili',
    displayNameKey: 'indexTranslate',
    displayName: 'Bilibili Index',
    supportsModels: true,
    builtin: {
        name: 'index-translate',
        url: 'https://index-translate.bilibili.com/v1',
        key: 'index',
        models: ['Index-Translate-35B-A3B', 'Index-Translate-9B', 'Index-Translate-2B'],
        extraParams: { temperature: 0, stream: false, chat_template_kwargs: { enable_thinking: false } }
    },
    translate: options => translateChat(options, {
        temperature: 0,
        stream: false,
        chat_template_kwargs: { enable_thinking: false }
    }, parseContent, 'Index-Translate-Client/1.0', 'Bilibili Index')
};
