'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sourceRoot = path.resolve(__dirname, '../src');
const databaseRoot = path.resolve(__dirname, '../database');

function loadModule(relativePath, dependencies) {
    const filename = path.join(sourceRoot, relativePath);
    const module = { exports: {} };
    const context = vm.createContext({
        module,
        exports: module.exports,
        Buffer,
        Date,
        Math,
        Number,
        Set,
        String,
        console: { error() {}, log() {}, warn() {} },
        process: { env: { JWT_SECRET: 'test-secret' } },
        require(name) {
            assert.ok(Object.hasOwn(dependencies, name), `Unmocked dependency ${name}`);
            return dependencies[name];
        },
    });
    const wrapper = new vm.Script(
        `(function(exports, require, module){\n${fs.readFileSync(filename, 'utf8')}\n})`,
        { filename }
    ).runInContext(context);
    wrapper(module.exports, context.require, module);
    return module.exports;
}

function response() {
    return {
        statusCode: 200,
        body: undefined,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
    };
}

function controllerWith(overrides = {}) {
    const calls = { send: [], generate: [], history: [], assistant: [], markRead: [] };
    const chat = {
        areTenants: async () => true,
        areVisibleMatches: async () => true,
        getOrCreateDirect: async () => 10,
        getOrCreateAi: async () => 20,
        listForUser: async () => [],
        isMember: async () => true,
        listMessages: async () => [],
        markRead: async (...args) => { calls.markRead.push(args); return true; },
        createMessage: async () => ({
            created: true,
            message: { message_id: 30, conversation_id: 20, sender_id: 7, body: 'hello' },
        }),
        getAssistantReply: async () => null,
        getAiHistoryBefore: async (...args) => { calls.history.push(args); return [{ role: 'model', content: 'prior' }]; },
        createAssistantMessage: async (...args) => {
            calls.assistant.push(args);
            return { created: true, message: { message_id: 31, conversation_id: 20, sender_id: null, kind: 'ai', body: 'answer' } };
        },
        ...overrides.chat,
    };
    const controller = loadModule('controllers/chatController.js', {
        '../models/chatModel': chat,
        '../middleware/ownershipMiddleware': { getUserId: user => user.user_id || user.userId },
        './aiController': {
            generateChatResponse: async (...args) => { calls.generate.push(args); return 'answer'; },
        },
        '../services/chatMessageService': {
            sendDirectMessage: async payload => {
                calls.send.push(payload);
                return { created: true, message: { message_id: 11, ...payload } };
            },
        },
    });
    return { controller, calls, chat };
}

test('direct-message eligibility delegates to the same scoreProfiles rule as roommate matching', async () => {
    let scoredProfiles;
    const db = {
        execute: async () => [[
            { user_id: 7, status: 'active', budget_min: '2000000', budget_max: '4000000', lifestyle_vector: '{"schema_version":2}' },
            { user_id: 9, status: 'active', budget_min: '2500000', budget_max: '4500000', lifestyle_vector: '{"schema_version":2}' },
        ]],
    };
    const Chat = loadModule('models/chatModel.js', {
        './roommateVacancyModel': {},
        '../config/database': db,
        '../utils/roommateMatching': {
            scoreProfiles: (mine, candidate) => { scoredProfiles = [mine, candidate]; return { score: 81 }; },
        },
    });

    assert.equal(await Chat.areVisibleMatches(7, 9), true);
    assert.equal(scoredProfiles[0].user_id, 7);
    assert.equal(scoredProfiles[1].user_id, 9);
    assert.equal(scoredProfiles[0].budget_min, 2000000);

    const RejectingChat = loadModule('models/chatModel.js', {
        './roommateVacancyModel': {},
        '../config/database': db,
        '../utils/roommateMatching': { scoreProfiles: () => null },
    });
    assert.equal(await RejectingChat.areVisibleMatches(7, 9), false);
});

test('shared send service emits REST/socket messages to every user room and is idempotent', async () => {
    const notifications = [];
    const emissions = [];
    let created = true;
    const service = loadModule('services/chatMessageService.js', {
        '../models/chatModel': {
            getConversationForMember: async () => ({ conversation_id: 44, kind: 'direct' }),
            createMessage: async () => ({
                created,
                message: { message_id: 70, conversation_id: 44, sender_id: 7, body: 'hello', client_message_id: 'retry-1' },
            }),
            getMemberIds: async () => [7, 9],
        },
        '../models/notificationModel': {
            create: async (...args) => { notifications.push(args); },
        },
    });
    service.setSocketServer({
        to(room) {
            return { emit(event, payload) { emissions.push({ room, event, payload }); } };
        },
    });

    const first = await service.sendDirectMessage({
        conversationId: 44,
        senderId: 7,
        body: 'hello',
        clientMessageId: 'retry-1',
    });
    assert.equal(first.created, true);
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0][0], 9);
    assert.ok(emissions.some(item => item.room === 'user:7' && item.event === 'message:new'));
    assert.ok(emissions.some(item => item.room === 'user:9' && item.event === 'message:new'));
    assert.ok(emissions.some(item => item.room === 'user:9' && item.event === 'conversation:unread'));
    assert.equal(emissions.some(item => item.room === 'user:7' && item.event === 'conversation:unread'), false);

    created = false;
    const emissionCount = emissions.length;
    await service.sendDirectMessage({ conversationId: 44, senderId: 7, body: 'hello', clientMessageId: 'retry-1' });
    assert.equal(notifications.length, 1);
    assert.equal(emissions.length, emissionCount);
});

test('REST send validates conversation, body, and client message IDs before persistence', async () => {
    const { controller, calls } = controllerWith();
    const invalid = [
        { params: { id: '0' }, body: { body: 'hello', clientMessageId: 'a' } },
        { params: { id: '2.5' }, body: { body: 'hello', clientMessageId: 'a' } },
        { params: { id: '2' }, body: { body: { text: 'hello' }, clientMessageId: 'a' } },
        { params: { id: '2' }, body: { body: 'hello', clientMessageId: 123 } },
        { params: { id: '2' }, body: { body: 'hello', clientMessageId: 'x'.repeat(101) } },
    ];
    for (const request of invalid) {
        const res = response();
        await controller.sendMessage({ ...request, user: { user_id: 7, role: 'tenant' } }, res);
        assert.equal(res.statusCode, 400);
    }
    assert.equal(calls.send.length, 0);

    const valid = response();
    await controller.sendMessage({
        params: { id: '2' },
        body: { body: ' hello ', clientMessageId: ' request-1 ' },
        user: { user_id: 7, role: 'tenant' },
    }, valid);
    assert.equal(valid.statusCode, 201);
    assert.equal(calls.send[0].body, 'hello');
    assert.equal(calls.send[0].clientMessageId, 'request-1');
});

test('AI retry reuses the persisted assistant reply without generating a duplicate', async () => {
    const existingAssistant = { message_id: 31, conversation_id: 20, sender_id: null, kind: 'ai', body: 'existing' };
    const { controller, calls } = controllerWith({
        chat: {
            createMessage: async () => ({
                created: false,
                message: { message_id: 30, conversation_id: 20, sender_id: 7, body: 'hello' },
            }),
            getAssistantReply: async () => existingAssistant,
        },
    });
    const res = response();
    await controller.chatWithAi({
        user: { user_id: 7, role: 'tenant' },
        body: { body: 'hello', clientMessageId: 'ai-request-1' },
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.assistantMessage, existingAssistant);
    assert.equal(calls.generate.length, 0);
    assert.equal(calls.assistant.length, 0);
    assert.equal(calls.markRead[0][2], 31);
});

test('AI generation uses only history preceding the persisted request and links its reply', async () => {
    const { controller, calls } = controllerWith();
    const res = response();
    await controller.chatWithAi({
        user: { user_id: 7, role: 'tenant' },
        body: { body: 'hello', clientMessageId: 'ai-request-2' },
    }, res);

    assert.equal(res.statusCode, 201);
    assert.equal(calls.history.length, 1);
    assert.equal(calls.history[0][2], 30);
    assert.equal(calls.generate[0][0], 'hello');
    assert.equal(calls.generate[0][1][0].content, 'prior');
    assert.equal(calls.assistant[0][3], 30);
});

test('markRead scopes an explicit cursor to the conversation and updates monotonically', async () => {
    const queries = [];
    const connection = {
        beginTransaction: async () => {},
        commit: async () => {},
        rollback: async () => {},
        release() {},
        async execute(sql, params) {
            queries.push({ sql, params });
            if (sql.includes('SELECT last_read_message_id')) return [[{ last_read_message_id: 50 }]];
            if (sql.includes('SELECT message_id FROM messages')) return [[{ message_id: 40 }]];
            if (sql.includes('UPDATE conversation_members')) return [{ affectedRows: 1 }];
            throw new Error(`Unexpected SQL: ${sql}`);
        },
    };
    const Chat = loadModule('models/chatModel.js', {
        './roommateVacancyModel': {},
        '../config/database': { getConnection: async () => connection },
        '../utils/roommateMatching': { scoreProfiles: () => null },
    });

    assert.equal(await Chat.markRead(12, 7, 40), true);
    const scopedLookup = queries.find(item => item.sql.includes('SELECT message_id FROM messages'));
    assert.deepEqual(Array.from(scopedLookup.params), [12, 40]);
    const update = queries.find(item => item.sql.includes('UPDATE conversation_members'));
    assert.match(update.sql, /GREATEST\(COALESCE\(last_read_message_id, 0\), \?\)/);
    assert.deepEqual(Array.from(update.params), [40, 12, 7]);
});

test('markRead rejects a cursor belonging to no message in the requested conversation', async () => {
    let updateCalled = false;
    const connection = {
        beginTransaction: async () => {},
        commit: async () => {},
        rollback: async () => {},
        release() {},
        async execute(sql) {
            if (sql.includes('SELECT last_read_message_id')) return [[{ last_read_message_id: 10 }]];
            if (sql.includes('SELECT message_id FROM messages')) return [[]];
            if (sql.includes('UPDATE conversation_members')) updateCalled = true;
            return [{ affectedRows: 0 }];
        },
    };
    const Chat = loadModule('models/chatModel.js', {
        './roommateVacancyModel': {},
        '../config/database': { getConnection: async () => connection },
        '../utils/roommateMatching': { scoreProfiles: () => null },
    });
    assert.equal(await Chat.markRead(12, 7, 999), false);
    assert.equal(updateCalled, false);
});

test('socket authentication requires a current tenant and joins only the per-user room', async () => {
    let middleware;
    let connectionHandler;
    let socketServerSet;
    const io = {
        use(handler) { middleware = handler; },
        on(event, handler) { if (event === 'connection') connectionHandler = handler; },
        to() { return { emit() {} }; },
    };
    const Chat = {
        isTenant: async id => id === 7,
        isMember: async () => true,
        markRead: async () => true,
    };
    const initialize = loadModule('realtime/chatSocket.js', {
        jsonwebtoken: { verify: token => token === 'tenant' ? { user_id: 7, role: 'tenant' } : { user_id: 8, role: 'landlord' } },
        '../models/chatModel': Chat,
        '../middleware/ownershipMiddleware': { getUserId: user => user.user_id || user.userId },
        '../services/chatMessageService': {
            roomForUser: id => `user:${id}`,
            sendDirectMessage: async () => ({ created: true, message: {} }),
            setSocketServer: value => { socketServerSet = value; },
        },
    });
    initialize(io);
    assert.equal(socketServerSet, io);

    let authError;
    await middleware({ handshake: { auth: { token: 'landlord' } } }, error => { authError = error; });
    assert.equal(authError.message, 'Unauthorized');

    const tenantSocket = { handshake: { auth: { token: 'tenant' } } };
    let tenantError = 'not-called';
    await middleware(tenantSocket, error => { tenantError = error; });
    assert.equal(tenantError, undefined);

    const joined = [];
    const handlers = {};
    tenantSocket.join = room => joined.push(room);
    tenantSocket.on = (event, handler) => { handlers[event] = handler; };
    connectionHandler(tenantSocket);
    assert.deepEqual(joined, ['user:7']);
    assert.equal(typeof handlers['message:send'], 'function');
});

test('Phase 6 migration installs rerunnable direct, AI, and AI-reply uniqueness', () => {
    const sql = fs.readFileSync(path.join(databaseRoot, 'phase6_messaging.sql'), 'utf8');
    assert.match(sql, /UNIQUE KEY uq_conversations_direct_pair/);
    assert.match(sql, /UNIQUE KEY uq_conversations_ai_user/);
    assert.match(sql, /UNIQUE KEY uq_messages_ai_reply/);
    assert.match(sql, /information_schema\.STATISTICS/);
    assert.match(sql, /phase6_conversation_merge/);
    assert.match(sql, /phase6_normalized_pairs/);
    assert.doesNotMatch(sql, /SET match_user_a_id = LEAST\(match_user_a_id, match_user_b_id\)/);
});

test('chat model has one user-message helper and no duplicate createAiMessage implementation', () => {
    const source = fs.readFileSync(path.join(sourceRoot, 'models/chatModel.js'), 'utf8');
    assert.equal((source.match(/static async createMessage\(/g) || []).length, 1);
    assert.equal(source.includes('createAiMessage'), false);
});
