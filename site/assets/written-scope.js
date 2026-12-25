// No customer fields, remote calls or credentials. These are requests, never orders.
(() => {
  const el = id => document.getElementById('scope-' + id);
  const product = el('product');
  const terms = {
    protect: ['Evaluation terms on request', 'Isolated tests only. No live signing, custody, payment reversal or customer funds.',
      'Please specify analyst access for POST /v1/protect/reconcile, environment requirements and test evidence for matching delivery, wrong tag, short delivery and source disagreement. Confirm how unknown customer credit is reported.'],
    desk: ['$4,000 monthly or $40,000 annually', 'Beta. Signed agreement and invoice required.',
      'Please confirm included checks, overage handling, audit export and webhook retry behavior.'],
    enterprise: ['From $120,000 annually', 'Scoped contract. Private deployment is separate. No uptime SLA is offered today.',
      'Please provide an evaluation plan covering evidence export, recovery tests, incident communication and deployment boundaries.'],
    embed: ['Feasibility review only', 'Proposed licensing route. Availability and redistribution rights require written agreement.',
      'Please assess embedding and branding rights, usage metering, data separation and support responsibilities.']
  };
  function update() {
    const [price, limits, request] = terms[product.value];
    const title = product.selectedOptions[0].text;
    const body = ['Please respond by email about ' + title + '.', price + ' — ' + limits, request,
      'Please include fees, exclusions, retention, support hours and acceptance criteria. This is an inquiry only.'].join('\n\n');
    el('price').textContent = price;
    el('limit').textContent = limits;
    el('text').value = body;
    el('email').href = 'mailto:institutions@noshashi.app?subject=' + encodeURIComponent('NOSHASHI | ' + title) + '&body=' + encodeURIComponent(body);
  }
  product.addEventListener('change', update);
  window.addEventListener('pageshow', update);
  update();
  el('save').hidden = false;
  el('save').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([el('text').value], {type:'text/plain;charset=utf-8'}));
    a.download = 'NOSHASHI-' + product.value + '-request.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  });
})();
