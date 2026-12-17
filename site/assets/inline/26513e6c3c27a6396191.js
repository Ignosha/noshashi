
(function(){
  var form=document.getElementById("er-form");
  var invoice=document.getElementById("er-invoice");
  var preview=document.getElementById("er-preview");
  var tiers={"issuer":"Issuer check ($950)","standard":"Standard ($2,500)","quarterly":"Quarterly ($7,500)","audit":"Audit support ($15,000)","listing":"Listing review ($750)","history":"Issuer history ($250)"};
  function value(name){return form.elements.namedItem(name).value.trim();}
  function addresses(name){return value(name).split(/[\s,]+/).filter(Boolean).join(",");}
  function sync(){
    var selected=form.querySelector('input[name="tier"]:checked');
    var tier=selected&&Object.hasOwn(tiers,selected.value)?selected.value:"standard";
    var params=new URLSearchParams();
    var details={org:value("organization"),issuers:addresses("issuers"),wallets:addresses("wallets"),books:addresses("books"),at:value("period_end")};
    Object.keys(details).forEach(function(k){if(details[k])params.set(k,details[k]);});
    preview.href="/evidence-report/build/?"+params.toString();
    var body=["Hi NOSHASHI,","","Please confirm the scope and delivery timing for this report.","",
      "Tier: "+tiers[tier],"Organization: "+details.org,"Issuing accounts: "+details.issuers,
      "Treasury wallets: "+details.wallets,"Order books: "+details.books,"Period end (UTC): "+details.at].join("\r\n");
    invoice.href="mailto:support@noshashi.app?subject="+encodeURIComponent("Ledger Evidence Report invoice request")+"&body="+encodeURIComponent(body);
  }
  var preset=new URLSearchParams(location.search).get("tier");
  if(preset&&Object.hasOwn(tiers,preset)){
    var radio=form.querySelector('input[name="tier"][value="'+preset+'"]');
    if(radio)radio.checked=true;
  }
  form.addEventListener("submit",function(e){e.preventDefault();});
  form.addEventListener("input",sync);
  form.addEventListener("change",sync);
  sync();
})();
