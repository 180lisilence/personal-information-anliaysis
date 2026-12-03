'use strict';

// 通用后台任务注册表：记录 scan / batch 等长任务的进度、结果、取消标记与重试上下文。
// 任务状态机：running → done / failed / stopped；结果在 finish() 后挂到 job.results。

const jobs = new Map();
let seq = 0;

function create(type, payload) {
  const id = 'j' + (++seq) + '_' + Date.now().toString(36);
  const job = {
    id,
    type,
    payload: payload || {},
    status: 'running',
    total: 0,
    done: 0,
    current: '',
    stopped: false,
    error: null,
    results: null,
    startedAt: Date.now(),
    finishedAt: null,
    logs: [],
  };
  jobs.set(id, job);
  return job;
}

function log(job, stage, msg, level) {
  if (!job) return;
  job.logs.push({ t: Date.now(), stage, msg: String(msg == null ? '' : msg), level: level || 'info' });
  if (job.logs.length > 500) job.logs.splice(0, 100);
}

function get(id) {
  return jobs.get(id) || null;
}

function stop(id) {
  const job = jobs.get(id);
  if (!job) return false;
  job.stopped = true;
  return true;
}

function finish(job, results, error) {
  if (!job) return;
  job.status = error ? 'failed' : (job.stopped ? 'stopped' : 'done');
  job.results = results || null;
  job.error = error || null;
  job.finishedAt = Date.now();
}

function snapshot(job) {
  if (!job) return null;
  return {
    id: job.id,
    type: job.type,
    status: job.status,
    total: job.total,
    done: job.done,
    current: job.current,
    stopped: job.stopped,
    error: job.error,
    ms: job.finishedAt ? job.finishedAt - job.startedAt : Date.now() - job.startedAt,
    startedAt: new Date(job.startedAt).toISOString(),
    logs: job.logs.slice(-200),
    result: job.results,
  };
}

function list(limit) {
  const n = Math.min(limit || 20, 100);
  return [...jobs.values()]
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, n)
    .map(snapshot);
}

module.exports = { create, get, stop, finish, log, snapshot, list };
