// A second, read-only sign-in at T3, for one thing only: the list of chats on the other machines T3 is linked to. T3 gives
// that list to its tools, not to the sign-in the board works with. It is made only after you said yes on the board, lives
// in memory, can change nothing anywhere, and is signed out when the board stops or you say no again. In T3 it stands under
// Settings, Sharing & access, as "First Brain: other machines".
import { createHash, randomBytes } from 'node:crypto';

export const READER = 'First Brain: other machines';
const BACK = 'http://127.0.0.1/first-brain'; // nobody is sent there. The code comes back in the answer.
const MCP = '2025-06-18';

export class ReaderError extends Error {
  constructor(message, code = 'failed') {
    super(message);
    this.code = code;
  }
}

export class Reader {
  #t3;
  #token = null;
  #session = null; // T3's name for the conversation, when it gives one
  #coming = null;
  #id = 1;
  used = false; // whether there is anything to sign out of

  constructor(t3) {
    this.#t3 = t3;
  }

  get in() {
    return Boolean(this.#token);
  }

  // Sign-ins left behind by a board that was killed.
  async tidy() {
    await this.#t3.signOutOf(READER).catch(() => {});
  }

  async leave() {
    const token = this.#token;
    this.#token = this.#session = null;
    if (token) await this.#post('/oauth/mcp/revoke', { token }, true).catch(() => {});
    await this.tidy();
  }

  async #post(where, body, form = false) {
    const response = await fetch(`${this.#t3.origin}${where}`, {
      method: 'POST',
      headers: { 'content-type': form ? 'application/x-www-form-urlencoded' : 'application/json', accept: 'application/json' },
      body: form ? new URLSearchParams(body) : JSON.stringify(body),
      signal: AbortSignal.timeout(20e3),
    });
    const said = await response.json().catch(() => ({}));
    if (!response.ok) throw new ReaderError(said.error_description ?? said.message ?? `T3 Code answered ${response.status}.`, 'refused');
    return said;
  }

  // The sign-in every outside tool goes through, with a one-time code that carries nothing but the right to read.
  async #enter() {
    this.used = true;
    const secret = randomBytes(32).toString('base64url');
    const state = randomBytes(12).toString('base64url');
    const client = await this.#post('/oauth/mcp/register', { client_name: READER, redirect_uris: [BACK], token_endpoint_auth_method: 'none' });
    const authorization = { response_type: 'code', client_id: client.client_id, redirect_uri: BACK, code_challenge: createHash('sha256').update(secret).digest('base64url'), code_challenge_method: 'S256', state };
    const { redirectTo } = await this.#post('/oauth/mcp/decision', { authorization, decision: { _tag: 'pairing-code', access: 'read-only', code: await this.#t3.readCode(READER) } });
    const back = new URL(redirectTo);
    if (back.searchParams.get('state') !== state || !back.searchParams.get('code')) throw new ReaderError(back.searchParams.get('error_description') ?? 'T3 Code did not let the board read.', 'refused');
    const got = await this.#post('/oauth/mcp/token', { grant_type: 'authorization_code', code: back.searchParams.get('code'), redirect_uri: BACK, client_id: client.client_id, code_verifier: secret }, true);
    // Less is fine, more is not.
    if (/operate|write|manage/.test(got.scope ?? '')) {
      await this.#post('/oauth/mcp/revoke', { token: got.access_token }, true).catch(() => {});
      throw new ReaderError('T3 Code gave more than the right to read.', 'refused');
    }
    this.#token = got.access_token;
    const hello = await this.#say('initialize', { protocolVersion: MCP, capabilities: {}, clientInfo: { name: 'first-brain', version: '1' } });
    if (!hello) throw new ReaderError('T3 Code did not answer.');
    await this.#say('notifications/initialized', undefined, true);
  }

  async #say(method, params, silent = false) {
    const response = await fetch(`${this.#t3.origin}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${this.#token}`,
        ...(method === 'initialize' ? {} : { 'mcp-protocol-version': MCP }),
        ...(this.#session ? { 'mcp-session-id': this.#session } : {}),
      },
      body: JSON.stringify({ jsonrpc: '2.0', ...(silent ? {} : { id: this.#id++ }), method, ...(params ? { params } : {}) }),
      signal: AbortSignal.timeout(45e3),
    });
    if (response.status === 401 || response.status === 404) {
      this.#token = this.#session = null;
      throw new ReaderError('T3 Code wants a new sign-in.', 'again');
    }
    this.#session = response.headers.get('mcp-session-id') ?? this.#session;
    if (silent) return null;
    if (!response.ok) throw new ReaderError(`T3 Code answered ${response.status}.`);
    const text = await response.text();
    // One answer, either as it is or as the last event of a stream.
    const json = (response.headers.get('content-type') ?? '').includes('event-stream') ? text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).at(-1) : text;
    const { result, error } = JSON.parse(json);
    if (error) throw new ReaderError(error.message ?? 'T3 Code refused this.');
    return result;
  }

  /** Asks one of T3's reading tools. */
  async ask(name, args = {}) {
    for (let go = 0; ; go++) {
      try {
        if (!this.#token) await (this.#coming ??= this.#enter().finally(() => (this.#coming = null)));
        const result = await this.#say('tools/call', { name, arguments: args });
        const said = result.structuredContent ?? JSON.parse(result.content?.find((c) => c.type === 'text')?.text ?? 'null');
        if (result.isError || said?.code) throw new ReaderError(said?.message ?? result.content?.[0]?.text ?? 'T3 Code refused this.', said?.code ?? 'failed');
        return said;
      } catch (error) {
        if (error.code !== 'again' || go) throw error;
      }
    }
  }
}
