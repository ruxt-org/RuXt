'use strict';
// RuXt Automation: scheduled jobs that start ordinary agent tasks.
// Every run goes through startTask(), so emergency stop, local-only mode, the
// website allowlist and agent permissions apply exactly as they do to tasks a
// person starts by hand.
const { execFile } = require('child_process');
const crypto = require('crypto');

const TICK_MS = 30 * 1000;
const IDLE_PAUSE_MS = 10 * 60 * 1000;
const SCHEDULES = ['manual', 'every-15m', 'hourly', 'daily', 'weekdays', 'weekly'];
const ACTIVE = ['awaiting-approval', 'queued', 'running'];
const DONE_TASK = ['completed', 'failed', 'error', 'cancelled', 'interrupted'];

function createAutomation({ db, startTask, getTaskStatus, getSettings, agentExists, log = null }) {
  const note = (level, msg, detail) => { try { log?.[level]?.('automation', msg, detail); } catch (_) {} };
  db.exec(`
    CREATE TABLE IF NOT EXISTS automation_jobs (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      name TEXT NOT NULL,
      prompt TEXT NOT NULL,
      schedule TEXT NOT NULL DEFAULT 'daily',
      time TEXT NOT NULL DEFAULT '09:00',
      weekday INTEGER NOT NULL DEFAULT 1,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      next_run_at INTEGER,
      last_run_at INTEGER,
      last_status TEXT
    );
    CREATE TABLE IF NOT EXISTS automation_runs (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      task_id TEXT,
      status TEXT NOT NULL,
      attempt INTEGER NOT NULL DEFAULT 1,
      manual INTEGER NOT NULL DEFAULT 0,
      dry_run INTEGER NOT NULL DEFAULT 0,
      due_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      started_at INTEGER,
      finished_at INTEGER,
      result TEXT
    );
    CREATE INDEX IF NOT EXISTS automation_runs_job ON automation_runs(job_id, created_at);
    CREATE INDEX IF NOT EXISTS automation_runs_status ON automation_runs(status);
  `);
  // A run you approved starts even if "Allow automation" was turned off while it waited.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('automation_runs') WHERE name = 'approved'").get()) db.exec('ALTER TABLE automation_runs ADD COLUMN approved INTEGER NOT NULL DEFAULT 0');

  const q = {
    jobs: db.prepare('SELECT * FROM automation_jobs ORDER BY created_at ASC'),
    job: db.prepare('SELECT * FROM automation_jobs WHERE id = ?'),
    insertJob: db.prepare(`INSERT INTO automation_jobs (id, agent_id, name, prompt, schedule, time, weekday, enabled, created_at, updated_at, next_run_at)
      VALUES (@id, @agent_id, @name, @prompt, @schedule, @time, @weekday, @enabled, @created_at, @updated_at, @next_run_at)`),
    updateJob: db.prepare(`UPDATE automation_jobs SET agent_id=@agent_id, name=@name, prompt=@prompt, schedule=@schedule, time=@time, weekday=@weekday,
      enabled=@enabled, updated_at=@updated_at, next_run_at=@next_run_at WHERE id=@id`),
    deleteJob: db.prepare('DELETE FROM automation_jobs WHERE id = ?'),
    deleteJobRuns: db.prepare("DELETE FROM automation_runs WHERE job_id = ? AND status IN ('awaiting-approval','queued')"),
    deleteJobHistory: db.prepare("DELETE FROM automation_runs WHERE job_id = ? AND status != 'running'"),
    setNext: db.prepare('UPDATE automation_jobs SET next_run_at = ? WHERE id = ?'),
    setLast: db.prepare('UPDATE automation_jobs SET last_run_at = ?, last_status = ? WHERE id = ?'),
    dueJobs: db.prepare("SELECT * FROM automation_jobs WHERE enabled = 1 AND schedule != 'manual' AND next_run_at IS NOT NULL AND next_run_at <= ?"),
    runs: db.prepare('SELECT * FROM automation_runs ORDER BY created_at DESC LIMIT ?'),
    run: db.prepare('SELECT * FROM automation_runs WHERE id = ?'),
    activeForJob: db.prepare("SELECT COUNT(*) AS n FROM automation_runs WHERE job_id = ? AND status IN ('awaiting-approval','queued','running')"),
    byStatus: db.prepare('SELECT * FROM automation_runs WHERE status = ? ORDER BY due_at ASC'),
    insertRun: db.prepare(`INSERT INTO automation_runs (id, job_id, status, attempt, manual, dry_run, due_at, created_at)
      VALUES (@id, @job_id, @status, @attempt, @manual, @dry_run, @due_at, @created_at)`),
    startRun: db.prepare("UPDATE automation_runs SET status = 'running', task_id = ?, started_at = ?, dry_run = ? WHERE id = ?"),
    finishRun: db.prepare('UPDATE automation_runs SET status = ?, finished_at = ?, result = ? WHERE id = ?'),
    setRunStatus: db.prepare('UPDATE automation_runs SET status = ? WHERE id = ?'),
    approveRun: db.prepare("UPDATE automation_runs SET status = 'queued', approved = 1 WHERE id = ?"),
    prune: db.prepare("DELETE FROM automation_runs WHERE id IN (SELECT id FROM automation_runs WHERE status NOT IN ('awaiting-approval','queued','running') ORDER BY created_at DESC LIMIT -1 OFFSET 300)")
  };

  const settings = () => {
    const a = getSettings()?.automation || {};
    return {
      enabled: a.enabled === true,
      dryRun: a.dryRun !== false,
      requireApproval: a.requireApproval !== false,
      pauseWhenLocked: a.pauseWhenLocked !== false,
      pauseWhenIdle: a.pauseWhenIdle === true,
      retryFailed: a.retryFailed !== false,
      maxRetries: Math.max(0, Math.min(5, Number(a.maxRetries ?? 2) || 0)),
      maxConcurrency: Math.max(1, Math.min(5, Number(a.maxConcurrency ?? 1) || 1))
    };
  };

  // ---- schedule maths (local time of this computer) ----
  function parseTime(value) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(value || ''));
    const h = m ? Math.min(23, Number(m[1])) : 9;
    const min = m ? Math.min(59, Number(m[2])) : 0;
    return { h, min };
  }
  function nextRunAt(job, from = Date.now()) {
    const { h, min } = parseTime(job.time);
    if (job.schedule === 'manual') return null;
    if (job.schedule === 'every-15m') return from + 15 * 60 * 1000;
    if (job.schedule === 'hourly') {
      const d = new Date(from); d.setSeconds(0, 0); d.setMinutes(min);
      if (d.getTime() <= from) d.setHours(d.getHours() + 1);
      return d.getTime();
    }
    const d = new Date(from); d.setHours(h, min, 0, 0);
    for (let i = 0; i < 8; i += 1) {
      const ok = d.getTime() > from && (
        job.schedule === 'daily' ||
        (job.schedule === 'weekdays' && d.getDay() >= 1 && d.getDay() <= 5) ||
        (job.schedule === 'weekly' && d.getDay() === Number(job.weekday))
      );
      if (ok) return d.getTime();
      d.setDate(d.getDate() + 1);
    }
    return null;
  }

  // ---- computer state ----
  const sh = (cmd, args) => new Promise((resolve) => execFile(cmd, args, { timeout: 4000, maxBuffer: 1024 * 1024 }, (err, out) => resolve(err ? '' : String(out || ''))));
  async function computerState() {
    if (process.platform === 'win32') return require('./win-native').lockAndIdle();
    if (process.platform !== 'darwin') return { locked: false, idleMs: 0 };
    const [root, hid] = await Promise.all([sh('ioreg', ['-n', 'Root', '-d1', '-a']), sh('ioreg', ['-c', 'IOHIDSystem', '-d4'])]);
    const locked = /<key>CGSSessionScreenIsLocked<\/key>\s*<true\/>/.test(root);
    const idleNs = Number((/"HIDIdleTime"\s*=\s*(\d+)/.exec(hid) || [])[1] || 0);
    return { locked, idleMs: Math.round(idleNs / 1e6) };
  }

  // ---- runs ----
  const newId = (prefix) => `${prefix}_${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
  function queueRun(job, { manual = false, attempt = 1, dueAt = Date.now(), approval = false } = {}) {
    const run = {
      id: newId('arun'), job_id: job.id, status: approval ? 'awaiting-approval' : 'queued',
      attempt, manual: manual ? 1 : 0, dry_run: 0, due_at: dueAt, created_at: Date.now()
    };
    q.insertRun.run(run);
    return run;
  }

  function dryRunPrompt(prompt) {
    return `DRY RUN (scheduled by RuXt Automation). Do not take any action: do not send, post, submit, buy, delete, or change files or accounts. `
      + `Describe step by step exactly what you would do for the request below, and what you would need from the user.\n\n## User request\n${prompt}`;
  }

  let lastState = { locked: false, idleMs: 0, pausedReason: '' };
  let pausedBefore = '';
  let ticking = false;

  async function tick() {
    if (ticking) return;
    ticking = true;
    try {
      const s = settings();
      const now = Date.now();

      // 1. Follow running runs to their task's end; queue a retry for failures.
      for (const run of q.byStatus.all('running')) {
        const task = run.task_id ? getTaskStatus(run.task_id) : null;
        if (task && !DONE_TASK.includes(String(task.status || '')) && !task.done) continue;
        const status = !task ? 'failed' : ['completed', 'cancelled'].includes(task.status) ? task.status : 'failed';
        const result = String(task?.result || (task ? '' : 'The task record was not found.')).slice(0, 4000);
        q.finishRun.run(status, now, result, run.id);
        q.setLast.run(now, status, run.job_id);
        const job = q.job.get(run.job_id);
        note(status === 'failed' ? 'warn' : 'info', `Job run ${status}: ${job?.name || run.job_id}`, { run: run.id, task: run.task_id, attempt: run.attempt });
        if (job && status === 'failed' && !run.manual && s.retryFailed && run.attempt <= s.maxRetries) {
          const backoff = Math.min(60, 2 ** run.attempt) * 60 * 1000; // 2, 4, 8 … minutes
          queueRun(job, { attempt: run.attempt + 1, dueAt: now + backoff });
          note('info', `Retry ${run.attempt} queued for ${job.name}`, { inMinutes: backoff / 60000 });
        }
      }

      // 2. Jobs that are due: one run each, never a flood of missed runs.
      for (const job of q.dueJobs.all(now)) {
        q.setNext.run(nextRunAt(job, now), job.id);
        if (!s.enabled) continue;
        if (q.activeForJob.get(job.id).n > 0) continue;
        queueRun(job, { approval: s.requireApproval });
        note('info', s.requireApproval ? `Job due, waiting for approval: ${job.name}` : `Job due: ${job.name}`, { job: job.id });
      }

      // 3. Start queued runs within the concurrency limit, unless paused.
      // On Windows each check starts PowerShell, so only check when a pause setting is on and a job is waiting.
      const worthChecking = process.platform !== 'win32'
        || (s.enabled && (s.pauseWhenLocked || s.pauseWhenIdle) && q.byStatus.all('queued').some((run) => !run.manual && run.due_at <= now));
      lastState = { ...(worthChecking ? await computerState() : { locked: false, idleMs: 0 }), pausedReason: '' };
      const wasPaused = pausedBefore;
      if (s.pauseWhenLocked && lastState.locked) lastState.pausedReason = 'The computer is locked.';
      else if (s.pauseWhenIdle && lastState.idleMs >= IDLE_PAUSE_MS) lastState.pausedReason = 'The computer is idle.';
      if (s.enabled && lastState.pausedReason !== wasPaused) note('debug', lastState.pausedReason ? `Paused: ${lastState.pausedReason}` : 'Resumed');
      pausedBefore = lastState.pausedReason;
      let running = q.byStatus.all('running').length;
      for (const run of q.byStatus.all('queued')) {
        if (running >= s.maxConcurrency) break;
        if (run.due_at > now) continue;
        if (!run.manual && ((!s.enabled && !run.approved) || lastState.pausedReason)) continue;
        const job = q.job.get(run.job_id);
        if (!job) { q.finishRun.run('cancelled', now, 'The job was deleted.', run.id); continue; }
        if (!agentExists(job.agent_id)) { q.finishRun.run('failed', now, 'This agent is no longer in the workspace.', run.id); q.setLast.run(now, 'failed', job.id); continue; }
        const dry = !run.manual && s.dryRun;
        try {
          const task = startTask(dry ? dryRunPrompt(job.prompt) : job.prompt, job.agent_id, { mode: dry ? 'ask' : 'run', automation: { jobId: job.id, runId: run.id } });
          q.startRun.run(task.id, now, dry ? 1 : 0, run.id);
          note('info', `Job started: ${job.name}`, { run: run.id, task: task.id, dryRun: dry, manual: run.manual === 1 });
          q.setLast.run(now, 'running', job.id);
          running += 1;
        } catch (error) {
          q.finishRun.run('failed', now, String(error.message || error).slice(0, 1000), run.id);
          q.setLast.run(now, 'failed', job.id);
          note('error', `Job could not start: ${job.name}: ${error.message || error}`);
        }
      }
      q.prune.run();
    } catch (error) {
      note('error', `Scheduler check failed: ${error.message}`);
    } finally {
      ticking = false;
    }
  }

  // ---- API helpers ----
  function cleanJob(input, existing = null) {
    const agent = String(input.agentId ?? existing?.agent_id ?? '').trim();
    const prompt = String(input.prompt ?? existing?.prompt ?? '').trim().slice(0, 4000);
    if (!agent || !agentExists(agent)) throw Error('Choose an agent for this job.');
    if (!prompt) throw Error('Write what the agent should do.');
    const schedule = SCHEDULES.includes(input.schedule) ? input.schedule : (existing?.schedule || 'daily');
    const { h, min } = parseTime(input.time ?? existing?.time);
    const job = {
      id: existing?.id || newId('ajob'),
      agent_id: agent,
      name: String(input.name ?? existing?.name ?? '').trim().slice(0, 80) || prompt.split(/\s+/).slice(0, 6).join(' '),
      prompt,
      schedule,
      time: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`,
      weekday: Math.max(0, Math.min(6, Number(input.weekday ?? existing?.weekday ?? 1) || 0)),
      enabled: (input.enabled ?? (existing ? existing.enabled === 1 : true)) ? 1 : 0,
      created_at: existing?.created_at || Date.now(),
      updated_at: Date.now()
    };
    job.next_run_at = job.enabled ? nextRunAt(job) : null;
    return job;
  }

  const publicJob = (job) => ({
    id: job.id, agentId: job.agent_id, name: job.name, prompt: job.prompt, schedule: job.schedule, time: job.time,
    weekday: job.weekday, enabled: job.enabled === 1, nextRunAt: job.next_run_at, lastRunAt: job.last_run_at, lastStatus: job.last_status
  });
  const publicRun = (run) => ({
    id: run.id, jobId: run.job_id, taskId: run.task_id, status: run.status, attempt: run.attempt, manual: run.manual === 1,
    dryRun: run.dry_run === 1, dueAt: run.due_at, createdAt: run.created_at, startedAt: run.started_at, finishedAt: run.finished_at,
    result: run.result ? String(run.result).slice(0, 600) : null
  });

  function overview() {
    const s = settings();
    return {
      settings: s,
      state: { locked: lastState.locked, idleMinutes: Math.floor(lastState.idleMs / 60000), pausedReason: lastState.pausedReason },
      jobs: q.jobs.all().map(publicJob),
      runs: q.runs.all(40).map(publicRun),
      waiting: q.byStatus.all('awaiting-approval').length
    };
  }

  const api = {
    overview,
    saveJob(input) {
      const existing = input.id ? q.job.get(String(input.id)) : null;
      if (input.id && !existing) throw Error('That job no longer exists.');
      const job = cleanJob(input, existing);
      (existing ? q.updateJob : q.insertJob).run(job);
      if (!job.enabled) q.deleteJobRuns.run(job.id);
      return publicJob(q.job.get(job.id));
    },
    deleteJob(id) {
      q.deleteJobHistory.run(id);
      q.deleteJob.run(id);
    },
    runNow(id) {
      const job = q.job.get(id);
      if (!job) throw Error('That job no longer exists.');
      if (q.activeForJob.get(id).n > 0) throw Error('This job is already waiting or running.');
      const run = queueRun(job, { manual: true });
      setTimeout(tick, 50);
      return publicRun(q.run.get(run.id));
    },
    decide(runId, approve) {
      const run = q.run.get(runId);
      if (!run || run.status !== 'awaiting-approval') throw Error('This run is no longer waiting for approval.');
      if (approve) q.approveRun.run(runId);
      else { q.finishRun.run('skipped', Date.now(), 'Skipped by you.', runId); q.setLast.run(Date.now(), 'skipped', run.job_id); }
      setTimeout(tick, 50);
      return publicRun(q.run.get(runId));
    },
    nextRunAt,
    tick
  };

  // Jobs saved before a restart keep their schedule; a time that passed while
  // RuXt was off runs once on the first tick, not once per missed slot.
  const timer = setInterval(tick, TICK_MS);
  timer.unref?.();
  setTimeout(tick, 5000).unref?.();
  return api;
}

module.exports = { createAutomation, SCHEDULES, ACTIVE };
