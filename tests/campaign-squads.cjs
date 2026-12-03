const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = fs.readFileSync('index.html','utf8');
function extract(from, to) {
  const start = html.indexOf(from);
  const end = html.indexOf(to,start+1);
  assert.ok(start>=0 && end>start,from);
  return html.slice(start,end);
}
const ctx = vm.createContext({s:{l:{core:1},cmdLv:{},commanders:[4,5,6,7],armies:[]}});
vm.runInContext(extract('function slots()', 'function marchGoal')+
  extract('function squadUse()', 'function planPower'),ctx);
for(const [level,slots] of [[1,1],[2,1],[3,2],[6,3],[9,4],[30,4]]){
  ctx.s.l.core=level;
  assert.equal(ctx.slots(),slots);
}
for(let a=0;a<4;a++)for(let b=1;b<4;b++){
  assert.equal(ctx.matchup([a],[b])+ctx.matchup([b],[a]),0);
}
assert.equal(ctx.matchup([5,4],[3]),7.5);
assert.equal(ctx.matchup([6],[1]),15);
assert.equal(ctx.matchup([7],[1]),-15);
ctx.s.armies=[{leaders:[5,6]}];
ctx.s.fieldConvoys=[{captain:4}];
assert.deepEqual(Array.from(ctx.availableLeaders()),[7]);
assert.equal(ctx.squadUse(),2);
for(let i=0;i<45;i++)ctx.earnCrewXP([7]);
assert.equal(ctx.s.cmdLv[7],10);
ctx.earnCrewXP([7]);
assert.equal(ctx.s.cmdLv[7],10);
console.log('Campaign squad progression checks passed');
