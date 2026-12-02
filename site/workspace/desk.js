const byId = id => document.getElementById(id);
const names = ['Issuer authority', 'Export evidence'];
const key = 'noshashi.workspace.v1';
let steps = [];
let evidenceUrl;
let busy = false;
try {
  const saved = JSON.parse(localStorage.getItem(key) || '{}');
  if (Array.isArray(saved.steps)) steps = names.filter((name, i) => saved.steps[i] === name && saved.steps[0] === names[0]);
  if (saved.paper === 'Graphite') byId('paper').value = saved.paper;
} catch {}
function render() {
  document.body.classList.toggle('graphite', byId('paper').value === 'Graphite');
  byId('steps').replaceChildren(...steps.map(name => {
    const item = document.createElement('li');
    item.textContent = name;
    return item;
  }));
  byId('run').disabled = busy || !steps.length;
  try { localStorage.setItem(key, JSON.stringify({steps, paper: byId('paper').value})); } catch {}
}
function add(name) {
  if (busy) return;
  if (name === names[steps.length]) steps.push(name);
  else byId('status').textContent = 'Add Issuer authority first, then Export evidence.';
  render();
}
function resetResult() {
  if (evidenceUrl) URL.revokeObjectURL(evidenceUrl);
  byId('download').hidden = true;
  byId('result').textContent = '';
  byId('status').textContent = '';
}
for (const tool of document.querySelectorAll('[data-step]')) {
  tool.onclick = () => add(tool.dataset.step);
  tool.ondragstart = event => event.dataTransfer.setData('text/plain', tool.dataset.step);
}
byId('steps').ondragover = event => event.preventDefault();
byId('steps').ondrop = event => { event.preventDefault(); add(event.dataTransfer.getData('text/plain')); };
byId('paper').onchange = render;
byId('clear').onclick = () => { if (!busy) { steps = []; resetResult(); render(); } };
byId('workflow').onsubmit = async event => {
  event.preventDefault();
  if (busy || !steps.length) return;
  busy = true;
  render();
  resetResult();
  byId('status').textContent = 'Reading issuer authority…';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch('/api/authority?issuer=' + encodeURIComponent(byId('issuer').value.trim()), {signal: controller.signal});
    if (!response.ok) throw new Error('Issuer lookup returned HTTP ' + response.status);
    const report = await response.json();
    if (report.error) throw new Error('The API returned an error: ' + JSON.stringify(report.error));
    const output = JSON.stringify(report, null, 2);
    byId('result').textContent = output;
    if (steps.includes(names[1])) {
      evidenceUrl = URL.createObjectURL(new Blob([output], {type:'application/json'}));
      byId('download').href = evidenceUrl;
      byId('download').hidden = false;
    }
    byId('status').textContent = 'Issuer response received.';
  } catch (error) {
    byId('status').textContent = 'Lookup failed. ' + error.message;
  } finally { clearTimeout(timer); busy = false; render(); }
};
render();