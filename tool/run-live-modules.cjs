/* Real PostgreSQL + Nest HTTP + Flutter repository verification. No remote services.
 * Run: node tool/run-live-modules.cjs
 * Prerequisites: installed backend/frontend dependencies, PostgreSQL, Flutter,
 * OpenSSL. Override PG_BIN, FLUTTER_ROOT or OPENSSL_EXE if needed.
 * All generated credentials/data stay in ignored .tmp; never load the project's
 * DATABASE_URL. Existing databases, SDKs and .env files are not modified.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const net = require('node:net');
const tls = require('node:tls');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const { Client } = require('pg');

const root = path.resolve(__dirname, '..');
const frontend = path.resolve(root, '../frontend');
const runId = `live_${Date.now()}`;
const runtimeStorage = path.join(root, '.tmp', 'live-api', runId);
fs.mkdirSync(runtimeStorage, { recursive: true });
// Windows PostgreSQL tools do not reliably decode Unicode argv paths.
const runtime = path.join(os.tmpdir(), `smart-grocery-${runId}`);
fs.symlinkSync(runtimeStorage, runtime, 'junction');
const pgBin = process.env.PG_BIN || 'C:/Program Files/PostgreSQL/18/bin';
const openssl =
  process.env.OPENSSL_EXE || 'C:/Program Files/Git/usr/bin/openssl.exe';
const flutter = process.env.FLUTTER_ROOT || path.join(os.homedir(), 'flutter');
const dart = path.join(flutter, 'bin/cache/dart-sdk/bin/dart.exe');
const flutterTool = path.join(flutter, 'bin/cache/flutter_tools.snapshot');
const secrets = [];
function secret() {
  const s = crypto.randomBytes(32).toString('base64url');
  secrets.push(s);
  return s;
}
function clean(s) {
  for (const value of secrets) s = s.split(value).join('[redacted]');
  return s.replace(
    /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
    '[token]',
  );
}
function stage(s) {
  process.stdout.write(`${s}\n`);
}
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
async function port() {
  const s = net.createServer();
  await new Promise((resolve, reject) => {
    s.once('error', reject);
    s.listen(0, '127.0.0.1', resolve);
  });
  const value = s.address().port;
  await new Promise((resolve) => s.close(resolve));
  return value;
}
function child(exe, args, env = process.env, cwd = root) {
  return spawn(exe, args, {
    env,
    cwd,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}
function capture(proc, filename) {
  let tail = '';
  const stream = fs.createWriteStream(path.join(runtime, filename));
  const receive = (b) => {
    const s = clean(b.toString());
    tail = (tail + s).slice(-12000);
    stream.write(s);
  };
  proc.stdout.on('data', receive);
  proc.stderr.on('data', receive);
  proc.once('close', () => stream.end());
  return () => tail;
}
async function command(exe, args, env, cwd, filename) {
  const proc = child(exe, args, env, cwd);
  const tail = capture(proc, filename);
  const code = await new Promise((resolve, reject) => {
    proc.once('error', reject);
    proc.once('exit', resolve);
  });
  if (code !== 0) throw new Error(`${filename} exited ${code}\n${tail()}`);
  return tail();
}
async function until(fn, timeout = 45000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const r = await fn();
      if (r) return r;
    } catch {}
    await delay(200);
  }
  throw new Error('Timed out waiting for local service');
}

// Local TLS SMTP sink. Normal TLS validation uses this run's own CA certificate.
// SMTP accepts fixture credentials, stores messages in memory and never relays.
async function mailSink() {
  const cert = path.join(runtime, 'localhost.pem');
  const key = path.join(runtime, 'localhost-key.pem');
  await command(
    openssl,
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:3072',
      '-nodes',
      '-sha256',
      '-days',
      '2',
      '-subj',
      '/CN=localhost',
      '-addext',
      'subjectAltName=DNS:localhost,IP:127.0.0.1',
      '-keyout',
      key,
      '-out',
      cert,
    ],
    process.env,
    root,
    'certificate.log',
  );
  const messages = new Map();
  const sockets = new Set();
  const server = tls.createServer(
    {
      key: fs.readFileSync(key),
      cert: fs.readFileSync(cert),
      minVersion: 'TLSv1.2',
    },
    (socket) => {
      sockets.add(socket);
      socket.once('close', () => sockets.delete(socket));
      socket.on('error', () => {});
      socket.write('220 localhost live-test\r\n');
      let pending = '',
        data = false,
        lines = [],
        recipients = [],
        loginStep = 0;
      socket.on('data', (buffer) => {
        pending += buffer.toString();
        while (pending.includes('\r\n')) {
          const i = pending.indexOf('\r\n');
          const line = pending.slice(0, i);
          pending = pending.slice(i + 2);
          if (data) {
            if (line !== '.') {
              lines.push(line.replace(/^\.\./, '.'));
              continue;
            }
            for (const recipient of recipients)
              messages.set(recipient.toLowerCase(), lines.join('\r\n'));
            data = false;
            lines = [];
            socket.write('250 queued locally\r\n');
            continue;
          }
          if (loginStep) {
            if (loginStep === 1) {
              loginStep = 2;
              socket.write('334 UGFzc3dvcmQ6\r\n');
            } else {
              loginStep = 0;
              socket.write('235 authenticated\r\n');
            }
            continue;
          }
          if (/^EHLO|^HELO/i.test(line))
            socket.write('250-localhost\r\n250-AUTH PLAIN LOGIN\r\n250 OK\r\n');
          else if (/^AUTH PLAIN/i.test(line))
            socket.write('235 authenticated\r\n');
          else if (/^AUTH LOGIN/i.test(line)) {
            loginStep = 1;
            socket.write('334 VXNlcm5hbWU6\r\n');
          } else if (/^MAIL FROM/i.test(line)) {
            recipients = [];
            socket.write('250 OK\r\n');
          } else if (/^RCPT TO/i.test(line)) {
            recipients.push(line.match(/<([^>]+)>/)[1]);
            socket.write('250 OK\r\n');
          } else if (/^DATA$/i.test(line)) {
            data = true;
            socket.write('354 End with dot\r\n');
          } else if (/^QUIT$/i.test(line)) socket.end('221 bye\r\n');
          else socket.write('250 OK\r\n');
        }
      });
    },
  );
  server.on('tlsClientError', () => {});
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    cert,
    port: server.address().port,
    messages,
    close: () => {
      for (const s of sockets) s.destroy();
      server.close();
    },
  };
}

async function main() {
  let postgres, app, db, smtp;
  const configFile = path.join(runtime, 'flutter-config.json');
  try {
    stage('1/7 Starting isolated PostgreSQL (SCRAM authentication)');
    const pgPort = await port();
    const apiPort = await port();
    const password = secret();
    const database = 'live_modules';
    const user = 'live_admin';
    const data = path.join(runtime, 'pgdata');
    const pwfile = path.join(runtime, 'pg-password');
    fs.mkdirSync(data);
    fs.writeFileSync(pwfile, password, { mode: 0o600 });
    await command(
      path.join(pgBin, 'initdb.exe'),
      [
        '-D',
        data,
        '-U',
        user,
        '--encoding=UTF8',
        '--locale=C',
        '--auth-local=scram-sha-256',
        '--auth-host=scram-sha-256',
        `--pwfile=${pwfile}`,
      ],
      process.env,
      root,
      'initdb.log',
    );
    fs.unlinkSync(pwfile);
    postgres = child(path.join(pgBin, 'postgres.exe'), [
      '-D',
      data,
      '-h',
      '127.0.0.1',
      '-p',
      String(pgPort),
    ]);
    const pgTail = capture(postgres, 'postgres.log');
    const connection = { host: '127.0.0.1', port: pgPort, user, password };
    await until(async () => {
      const c = new Client({ ...connection, database: 'postgres' });
      try {
        await c.connect();
        await c.end();
        return true;
      } catch {
        await c.end().catch(() => {});
        if (postgres.exitCode !== null) throw new Error(pgTail());
      }
    });
    const admin = new Client({ ...connection, database: 'postgres' });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${database}`);
    await admin.end();
    db = new Client({ ...connection, database });
    await db.connect();
    const identity = (
      await db.query(
        "SELECT current_database() AS name, current_setting('data_directory') AS dir",
      )
    ).rows[0];
    assert.equal(identity.name, database);
    assert.equal(
      fs.realpathSync(identity.dir).toLowerCase(),
      fs.realpathSync(data).toLowerCase(),
    );
    stage('2/7 Applying real Prisma migrations and building Backend');
    smtp = await mailSink();
    const env = {
      ...process.env,
      DATABASE_URL: `postgresql://${user}:${password}@127.0.0.1:${pgPort}/${database}?schema=public`,
      PORT: String(apiPort),
      NODE_ENV: 'test',
      ENABLE_CRON_JOBS: 'false',
      APP_TIME_ZONE: 'Asia/Ho_Chi_Minh',
      JWT_ACCESS_TOKEN_SECRET: secret(),
      JWT_ACCESS_TOKEN_EXPIRATION: '5',
      JWT_REFRESH_TOKEN_EXPIRATION: '86400',
      MAIL_HOST: '127.0.0.1',
      MAIL_PORT: String(smtp.port),
      MAIL_USER: 'fixture',
      MAIL_PASS: secret(),
      MAIL_FROM: 'fixture@example.invalid',
      NODE_EXTRA_CA_CERTS: smtp.cert,
      FIREBASE_PROJECT_ID: '',
      FIREBASE_CLIENT_EMAIL: '',
      FIREBASE_PRIVATE_KEY: '',
      SUPABASE_URL: '',
      SUPABASE_SERVICE_ROLE_KEY: '',
      SUPABASE_FOOD_BUCKET: '',
      CORS_ORIGINS: 'http://localhost:5173',
    };
    await command(
      process.execPath,
      [
        'node_modules/prisma/build/index.js',
        'migrate',
        'deploy',
        '--config',
        'prisma7.config.ts',
      ],
      env,
      root,
      'migrations.log',
    );
    await command(
      process.execPath,
      [
        'node_modules/prisma/build/index.js',
        'generate',
        '--config',
        'prisma7.config.ts',
      ],
      env,
      root,
      'generate.log',
    );
    await command(
      process.execPath,
      ['node_modules/@nestjs/cli/bin/nest.js', 'build'],
      env,
      root,
      'build.log',
    );
    stage(
      '3/7 Starting actual Nest application; registering/verifying test accounts',
    );
    app = child(process.execPath, ['dist/src/main.js'], env);
    const appTail = capture(app, 'backend.log');
    const baseUrl = `http://127.0.0.1:${apiPort}/it4788/`;
    await until(async () => {
      if (app.exitCode !== null) throw new Error(appTail());
      const r = await fetch(`${baseUrl}user`);
      return r.status === 401;
    });
    const sessions = {};
    const credentials = {};
    async function request(role, method, endpoint, body, expected) {
      const session = sessions[role];
      const send = () =>
        fetch(baseUrl + endpoint, {
          method,
          headers: {
            'content-type': 'application/json',
            ...(session
              ? { authorization: `Bearer ${session.accessToken}` }
              : {}),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
      let response = await send();
      if (response.status === 401 && session) {
        const r = await fetch(baseUrl + 'user/refresh-token', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ refreshToken: session.refreshToken }),
        });
        assert.equal(r.status, 201, 'real refresh');
        const tokens = await r.json();
        Object.assign(session, tokens);
        secrets.push(tokens.accessToken, tokens.refreshToken);
        response = await send();
      }
      const text = await response.text();
      const value = text ? JSON.parse(text) : null;
      if (expected !== undefined)
        assert.equal(
          response.status,
          expected,
          `${method} ${endpoint}: ${JSON.stringify(value)}`,
        );
      else
        assert.ok(
          response.ok,
          `${method} ${endpoint} ${response.status}: ${JSON.stringify(value)}`,
        );
      return value;
    }
    for (const role of ['leader', 'member', 'other', 'solo']) {
      const email = `${runId}.${role}@example.invalid`;
      const pass = secret();
      credentials[role] = { email, password: pass };
      const created = await request(null, 'POST', 'user', {
        email,
        password: pass,
        name: `Live ${role}`,
      });
      const raw = await until(() => smtp.messages.get(email));
      const decoded = raw
        .replace(/=\r\n/g, '')
        .replace(/=([0-9a-f]{2})/gi, (_, h) =>
          String.fromCharCode(parseInt(h, 16)),
        );
      const otp = decoded.match(/<h2\b[^>]*>\s*(\d{6})\s*<\/h2>/i)?.[1];
      assert.ok(otp, 'OTP from real rendered local verification email');
      secrets.push(otp);
      await request(null, 'POST', 'user/verify-email', { email, code: otp });
      const session = await request(null, 'POST', 'user/login', {
        email,
        password: pass,
      });
      secrets.push(session.accessToken, session.refreshToken);
      sessions[role] = { ...session, id: created.id };
      await request(role, 'PUT', 'user', { username: `live_${role}` });
    }
    // Fixture provisioning in this run's OWN database; actual JWT guard queries this role.
    await db.query('UPDATE users SET is_system_admin = true WHERE id = $1', [
      sessions.leader.id,
    ]);
    const group = await request('leader', 'POST', 'user/group', {
      name: 'Live family A',
    });
    const otherGroup = await request('other', 'POST', 'user/group', {
      name: 'Live family B',
    });
    await request('leader', 'POST', 'user/group/add', {
      username: 'live_member',
    });
    stage('4/7 Creating catalog fixtures through real authorized APIs');
    const unit = await request('leader', 'POST', 'units', {
      name: 'Live kilogram',
      abbreviation: 'kg',
    });
    const alternateUnit = await request('leader', 'POST', 'units', {
      name: 'Live gram',
      abbreviation: 'g',
    });
    const category = await request('leader', 'POST', 'categories', {
      name: 'Live vegetables',
    });
    const food = await request('leader', 'POST', 'foods', {
      name: 'Live carrot',
      categoryId: category.id,
      defaultUnitId: unit.id,
    });
    const food2 = await request('leader', 'POST', 'foods', {
      name: 'Live potato',
      categoryId: category.id,
      defaultUnitId: unit.id,
    });
    const privateCategory = await request('other', 'POST', 'categories', {
      name: 'Private B',
      groupId: otherGroup.id,
    });
    const privateFood = await request('other', 'POST', 'foods', {
      name: 'Private B food',
      categoryId: privateCategory.id,
      defaultUnitId: unit.id,
      groupId: otherGroup.id,
    });
    await request(
      'member',
      'POST',
      'units',
      { name: 'Forbidden', abbreviation: 'bad' },
      403,
    );
    await request('member', 'GET', `foods/${privateFood.id}`, undefined, 403);
    await request(null, 'GET', 'fridge-items', undefined, 401);
    // History fixtures intentionally cover nullable group/sentAt and every delivery state.
    for (const [role, status, groupId] of [
      ['member', 'SENT', group.id],
      ['member', 'FAILED', null],
      ['solo', 'PENDING', null],
      ['other', 'SENT', otherGroup.id],
    ]) {
      await db.query(
        `INSERT INTO notification_logs(user_id,group_id,notification_type,title,body,status,sent_at)
        VALUES($1,$2,'LIVE_HISTORY','Live notification','Own fixture only',$3::notification_status,CASE WHEN $3::text='SENT' THEN now() ELSE NULL END)`,
        [sessions[role].id, groupId, status],
      );
    }
    // Make config tokens current (refresh rotation is real, no fabricated token).
    for (const role of Object.keys(sessions))
      await request(role, 'GET', 'user');
    fs.writeFileSync(
      configFile,
      JSON.stringify({
        baseUrl,
        sessions,
        groupId: group.id,
        otherGroupId: otherGroup.id,
        unitId: unit.id,
        alternateUnitId: alternateUnit.id,
        foodId: food.id,
        food2Id: food2.id,
        privateFoodId: privateFood.id,
      }),
      { mode: 0o600 },
    );
    stage('5/7 Running Flutter repositories against real HTTP + PostgreSQL');
    const output = await command(
      dart,
      [
        flutterTool,
        'test',
        '--no-pub',
        '--reporter',
        'expanded',
        `--dart-define=LIVE_API_CONFIG=${configFile}`,
        'tool/live_api/live_modules_test.dart',
      ],
      { ...process.env },
      frontend,
      'flutter-live.log',
    );
    stage(
      output
        .split(/\r?\n/)
        .filter((s) => /All tests passed|\+\d+.*:/i.test(s))
        .join('\n'),
    );
    stage('6/7 Verifying persisted database state and audit invariants');
    const checks = [];
    // Flutter has legitimately rotated the original refresh tokens. Sign in
    // again normally for independent API/DB checks; never reuse a revoked token.
    sessions.member = {
      ...(await request(null, 'POST', 'user/login', credentials.member)),
      id: sessions.member.id,
    };
    secrets.push(sessions.member.accessToken, sessions.member.refreshToken);
    const businessTables = [
      'units',
      'categories',
      'foods',
      'fridge_items',
      'inventory_events',
      'recipes',
      'recipe_ingredients',
      'meal_plans',
      'meal_plan_items',
      'shopping_lists',
      'shopping_list_items',
      'notification_logs',
    ];
    async function snapshot() {
      const rows = [];
      // A pg Client executes one statement at a time. Keep reads sequential.
      for (const table of businessTables) {
        const result = await db.query(
          `SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id), '[]'::jsonb)::text AS snapshot FROM ${table} t`,
        );
        rows.push(result.rows[0].snapshot);
      }
      return rows;
    }
    const beforePreview = await snapshot();
    await request('member', 'POST', 'meal-suggestions/preview', {
      maxResults: 50,
      servings: '4',
    });
    await request('member', 'POST', 'shopping-suggestions/preview', {
      from: '2099-03-01',
      to: '2099-05-01',
    });
    assert.deepEqual(
      await snapshot(),
      beforePreview,
      'Both preview APIs preserve every business row',
    );
    checks.push('Both previews leave all 12 business tables unchanged');
    async function check(label, sql, values, expected) {
      const result = (await db.query(sql, values)).rows[0];
      assert.equal(Number(result.n), expected, label);
      checks.push(label);
    }
    await check(
      'No negative stock',
      'SELECT count(*) n FROM fridge_items WHERE quantity < 0',
      [],
      0,
    );
    await check(
      'Cross-group stock isolation',
      'SELECT count(*) n FROM fridge_items WHERE group_id=$1',
      [otherGroup.id],
      0,
    );
    await check(
      'Actual verification tokens consumed',
      'SELECT count(*) n FROM email_verification_tokens WHERE consumed_at IS NOT NULL',
      [],
      4,
    );
    const audit = (
      await db.query(`SELECT (SELECT count(*) FROM inventory_events) AS inventory_events,
      (SELECT count(*) FROM auth_refresh_tokens WHERE revoked_at IS NOT NULL) AS rotated_refresh_tokens,
      (SELECT count(*) FROM meal_plans WHERE status='COMPLETED') AS completed_plans,
      (SELECT count(*) FROM notification_logs) AS notifications`)
    ).rows[0];
    assert.ok(Number(audit.inventory_events) > 0);
    assert.ok(Number(audit.rotated_refresh_tokens) > 0);
    assert.ok(Number(audit.completed_plans) > 0);
    const report = {
      runId,
      finishedAt: new Date().toISOString(),
      database: 'isolated local PostgreSQL',
      checks,
      audit,
      result: 'PASS',
    };
    fs.writeFileSync(
      path.join(runtime, 'result.json'),
      JSON.stringify(report, null, 2),
    );
    stage(`DB checks passed: ${JSON.stringify(audit)}`);
    stage(
      `7/7 PASS. Sanitized report/logs: ${path.relative(root, runtimeStorage)}`,
    );
  } finally {
    if (fs.existsSync(configFile)) fs.unlinkSync(configFile);
    if (app && app.exitCode === null) {
      app.kill();
      await delay(500);
    }
    if (db) await db.end().catch(() => {});
    if (postgres && postgres.exitCode === null)
      await command(
        path.join(pgBin, 'pg_ctl.exe'),
        ['-D', path.join(runtime, 'pgdata'), 'stop', '-m', 'fast', '-w'],
        process.env,
        root,
        'shutdown.log',
      ).catch(() => postgres.kill());
    if (smtp) smtp.close();
  }
}
main().catch((error) => {
  process.stderr.write(clean(error.stack || String(error)) + '\n');
  process.exitCode = 1;
});
