/**
 * "What can I run?" self-test. Run with: npm test
 *
 * The list is only useful if it agrees with the engine that gates launches, so
 * these pin that agreement and the ordering, not specific model counts.
 */
import { listRunnableModels } from '../utils/whatFits';
import { evaluateAuthorityDecision } from '../utils/authorityEngine';
import { FULL_MATRIX } from '../utils/modelMatrix';

const hw = { free: 22, total: 24, bandwidth: 900 }; // a 24 GB card
const ctx = 8192;
const list = listRunnableModels(hw, ctx);
const fails: string[] = [];
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) fails.push(msg); };

check(list.length === Object.keys(FULL_MATRIX).length, 'every model in the matrix is listed exactly once');

check(list.every(m => m.status === evaluateAuthorityDecision({ modelId: m.id, targetContext: ctx }, hw).status),
    'each verdict matches the launch gate for the same model and context');

const rank = { ALLOW: 0, DOWNGRADED: 1, DENY: 2 } as const;
check(list.every((m, i) => i === 0 || rank[list[i - 1].status] <= rank[m.status]),
    'fitting models come before downgraded, downgraded before denied');

const allowed = list.filter(m => m.status === 'ALLOW');
check(allowed.every((m, i) => i === 0 || allowed[i - 1].paramsB >= m.paramsB),
    'within a status, larger models come first');

const byId = new Map(list.map(m => [m.id, m]));
check(byId.get('GPT-OSS-120B')?.status === 'DENY', 'a 117B MoE is denied on a 24 GB card');
check(byId.get('DeepSeek-R1-Distill-Qwen-7B')?.status === 'ALLOW', 'a 7B is allowed on a 24 GB card');
check(list.filter(m => m.status === 'DOWNGRADED').every(m => m.context <= ctx),
    'a downgraded model never exceeds the requested context');

const tiny = listRunnableModels({ free: 0.5, total: 1, bandwidth: 100 }, ctx);
check(tiny.every(m => m.status === 'DENY'), 'nothing fits in 0.5 GB');

console.log(`\n${fails.length ? 'FAILED' : 'all passed'}`);
if (fails.length) process.exit(1);
