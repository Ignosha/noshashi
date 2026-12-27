(() => {
  const byId = id => document.getElementById(id);
  const cases = byId('wr-cases'), run = byId('wr-run'), status = byId('wr-status'), result = byId('wr-result'), download = byId('wr-download');
  if (!cases || !run || !status || !result || !download) return;
  const allowed = new Set(['clean','short-delivery','missing-journal','duplicate-journal']);
  const decisions = new Set(['GO','HOLD','NO-GO']);
  const caseTitles = {'clean':'Clean match','short-delivery':'Amount mismatch','missing-journal':'Missing accounting record','duplicate-journal':'Duplicate accounting records'};
  const idPattern = /^[A-Za-z0-9][A-Za-z0-9:._/@-]{0,159}$/;
  const checkStates = new Set(['PASS','UNKNOWN','MISMATCH']);
  const labels = {
    approval:'Approval',custody:'Custody',chain:'Finalized delivery',accounting:'Accounting',
    distinct_runs:'Distinct runs',comparable_scope:'Comparable withdrawals',signing_change:'Signing scheme change'
  };
  const missingAccounting = 'No accounting record supplied for this payout.';
  const importantReasons = {
    no_posted_record_supplied:missingAccounting,
    actual_delivery_differs_from_approval:'Delivered payment differs from approval.',
    multiple_posted_entries:'More than one accounting record matches this payout.',
    posting_completeness_or_linked_delivery_not_established:'The supplied records don’t show exactly one accounting record for this payout.',
    supplied_receipts_show_expected_scheme_change:'The supplied receipts show the expected scheme change.',
    approved_final_delivery_details_incomplete:'Final delivery or approval evidence is incomplete.',
    record_supplied_as_approved:'Supplied record shows an approval.',
    broadcast_record_matches_approval:'The custody record matches the approved withdrawal.',
    supplied_final_delivery_matches_approval:'The supplied delivery matches the approval.',
    one_matching_posting_in_declared_complete_input:'One accounting record matches in the supplied records.',
    distinct_supplied_run_ids:'The two runs use distinct references.',
    expected_test_payment_attributes_match:'Expected payment attributes match.'
  };
  let evidence, running=false;
  const set = (id,value)=>{byId(id).textContent=value;};
  function showAmount(id, record) {
    const raw = record?.amountAtomic;
    if (typeof raw !== 'string' || !/^(0|[1-9][0-9]{0,77})$/.test(raw)) throw new Error('Invalid amount');
    const details = byId(id+'-details');
    details.open = false;
    // Only convert the demo's known native NEAR denomination. Keep exact digits.
    if (record.chain === 'near' && record.asset === 'native:near') {
      const digits = raw.padStart(25, '0');
      const whole = digits.slice(0, -24);
      const fraction = digits.slice(-24).replace(/0+$/, '');
      set(id, whole+(fraction ? '.'+fraction : '')+' NEAR');
      set(id+'-raw', raw+' yoctoNEAR');
      details.hidden = false;
    } else {
      set(id, raw+' (base units)');
      set(id+'-raw', '');
      details.hidden = true;
    }
  }
  function checks(id, values, afterDeliveryBlocked = false) {
    if (!Array.isArray(values) || values.length > 4) throw new Error('Invalid checks');
    const rows=values.map(c=>{
      if (!Object.hasOwn(labels,c.id)||!checkStates.has(c.status)||typeof c.reason!=='string') throw new Error('Invalid check');
      const row=document.createElement('li'), heading=document.createElement('span'), detail=document.createElement('p');
      // The API response still carries UNKNOWN. Explain an explicitly blocked
      // dependent check without presenting supplied facts as a verified pass.
      const notEvaluated = afterDeliveryBlocked && c.status === 'UNKNOWN' &&
        ((c.id === 'accounting' && c.reason === 'posting_completeness_or_linked_delivery_not_established') ||
         (c.id === 'signing_change' && c.reason === 'expected_or_observed_after_signer_not_established'));
      heading.className='wr-checkstate';
      heading.dataset.check=notEvaluated ? 'NOT_EVALUATED' : c.status;
      heading.textContent=labels[c.id]+' / '+(notEvaluated ? 'NOT EVALUATED' : c.status);
      detail.textContent=notEvaluated
        ? 'The after-change delivery mismatch prevents this check from reaching a conclusion.'
        : Object.hasOwn(importantReasons,c.reason) ? importantReasons[c.reason] : c.reason.replaceAll('_',' ')+'.';
      row.append(heading,detail);
      return row;
    });
    byId(id).replaceChildren(...rows);
  }
  function render(data, selected) {
    const report=data?.report;
    if (data?.caseId!==selected || data.environment!=='synthetic_fixture' || !decisions.has(data.gate) ||
        report?.schema!=='noshashi.withdrawal-rehearsal.v1' || report?.provenance!=='caller_supplied_not_independently_verified' ||
        !/^sha256:[0-9a-f]{64}$/.test(report?.evidenceDigest) || typeof data.next?.owner!=='string' || typeof data.next?.action!=='string') throw new Error('Invalid public evidence');
    for (const stage of ['before','after']) {
      const fixture=data.fixture?.[stage], run=report[stage];
      if (fixture?.receipt?.network !== 'synthetic-testnet' ||
          ![fixture?.runId,fixture?.orderId,fixture?.receipt?.txId].every(v=>typeof v==='string'&&idPattern.test(v)) ||
          fixture.runId!==run?.runId || fixture.orderId!==run?.orderId) throw new Error('Invalid synthetic reference');
      set('wr-'+stage+'-refs', 'Run '+run.runId+' / Order '+run.orderId+' / Tx '+fixture.receipt.txId);
    }
    const afterDeliveryBlocked = report.after.checks?.some(c=>c.id==='chain' && c.status==='MISMATCH');
    checks('wr-before',report.before.checks);
    checks('wr-after',report.after.checks,afterDeliveryBlocked);
    checks('wr-comparison',report.comparison,afterDeliveryBlocked);
    byId('wr-gate').dataset.gate=data.gate;
    set('wr-gate', data.gate);
    set('wr-owner', data.next.owner);
    const blockingStage = ['before','after'].includes(data.next.stage) ? data.next.stage : undefined;
    // Repeat the affected reference beside the gate so Finance/Ops need not
    // hunt through the full readout, while showing no arbitrary real IDs.
    byId('wr-blocker-refs').hidden = !blockingStage;
    set('wr-blocker-refs', blockingStage ? byId('wr-'+blockingStage+'-refs').textContent : '');
    const isMissingAccounting = data.gate === 'HOLD' && data.next.reason === 'no_posted_record_supplied';
    set('wr-why', isMissingAccounting ? missingAccounting : '');
    byId('wr-why').hidden = !isMissingAccounting;
    set('wr-next', isMissingAccounting ? 'Find the accounting record for the after-change order and transaction shown under After. Obtain a complete accounting export before rechecking.' : data.next.check==='accounting' ? 'Reconcile the supplied accounting records to the order and transaction shown below. Obtain a complete accounting export.' : data.next.action);
    set('wr-digest', report.evidenceDigest);
    set('wr-limit', report.limitation);
    set('wr-signer-transition',data.fixture.before.receipt.signingScheme+' → '+data.fixture.after.receipt.signingScheme);
    showAmount('wr-expected',data.fixture.after.approval);
    showAmount('wr-delivered',data.fixture.after.receipt);
    const postings = data.fixture.after.postings;
    const supplied = Array.isArray(postings) ? postings.filter(p=>p.status==='posted').length : 0;
    set('wr-posted',String(supplied)+(data.fixture.after.postingsComplete===true && Array.isArray(postings)
      ? ' supplied (declared complete export)'
      : ' supplied (complete export unavailable)'));
  }
  function updateLinks(choice) {
    if (!allowed.has(choice)) return;
    byId('wr-case-link').href='/withdrawal-rehearsal/?case='+encodeURIComponent(choice);
    byId('wr-api-link').href='/api/v1/rehearsals/sample?case='+encodeURIComponent(choice);
  }
  cases.addEventListener('change',()=>{
    updateLinks(cases.querySelector('input:checked')?.value);
    result.hidden=true;
    evidence=undefined;
    download.disabled=true;
    status.textContent='';
  });
  async function runRehearsal(){
    if (running) return;
    const choice=cases.querySelector('input:checked')?.value;
    if (!allowed.has(choice)) return;
    updateLinks(choice);
    cases.disabled=true; running=true; run.setAttribute('aria-disabled','true');
    result.hidden=true; evidence=undefined; download.disabled=true;
    status.textContent='Comparing synthetic records…';
    const timeout=new AbortController(), timer=setTimeout(()=>timeout.abort(),8000);
    try {
      const response=await fetch('/api/v1/rehearsals/sample?case='+encodeURIComponent(choice),{signal:timeout.signal,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new Error('Sample unavailable');
      const data=await response.json();
      render(data,choice);
      evidence=data; download.disabled=false; result.hidden=false;
      status.textContent='Rehearsal complete: '+data.gate+'. '+caseTitles[choice]+'. Next owner: '+data.next.owner+'.';
    } catch {
      status.textContent='No evidence received. No gate was assigned. Try again.';
    } finally {
      clearTimeout(timer); cases.disabled=false; running=false; run.removeAttribute('aria-disabled');
    }
  }
  run.addEventListener('click',runRehearsal);
  // Only one exact allow-listed synthetic case may trigger a read-only GET.
  // Multiple or extra query fields are ignored rather than forwarded.
  const query = new URLSearchParams(window.location.search);
  const requested = query.get('case');
  if (query.getAll('case').length===1 && [...query.keys()].length===1 && allowed.has(requested)) {
    const input = cases.querySelector('input[value="'+requested+'"]');
    if (input) {
      input.checked=true;
      void runRehearsal();
    }
  }
  download.addEventListener('click',()=>{
    if (!evidence) return;
    const blob=new Blob([JSON.stringify(evidence,null,2)+'\n'],{type:'application/json'});
    const link=document.createElement('a');
    link.href=URL.createObjectURL(blob);
    link.download='noshashi-rehearsal-'+evidence.caseId+'.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  });
})();

