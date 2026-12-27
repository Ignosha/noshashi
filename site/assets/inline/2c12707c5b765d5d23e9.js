
(function(){
  function esc(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){
    return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
  var ADDRESS=/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
  function say(el,text,tone){el.textContent=text;el.setAttribute("data-tone",tone||"");}

  var form=document.getElementById("dp-form"); if(!form)return;
  var $=function(id){return document.getElementById(id);};
  var status=$("dp-status"), out=$("dp-out"), buttons=[$("dp-go"),$("dp-real"),$("dp-one")];
  var HEX=/^[A-Fa-f0-9]{64}$/;
  var REAL="C5254E2682753C69961B6B71C89BBB6CF14ACE7354B8AAB11C1E6B939EFC7C07";
  var TITLE={IN_DOMAIN:["t-go","Yes. Every account was allowed."],NOT_IN_DOMAIN:["t-nogo","No. At least one account was not allowed."],
    UNDETERMINED:["t-hold","Cannot tell from the ledger."]};
  var ONE={IN_DOMAIN:["t-go","Allowed"],NOT_IN_DOMAIN:["t-nogo","Not allowed"],UNDETERMINED:["t-hold","Cannot tell"]};
  var WHY={DOMAIN_OWNER:"Owns the market",CREDENTIAL:"Held a valid credential",NO_VALID_CREDENTIAL:"No valid credential",
    NO_SUCH_DOMAIN:"The market did not exist yet, or had been deleted",CHANGED_IN_THIS_LEDGER:"Access changed in this same ledger"};
  var ROLE={SENDER:"sent it",RECEIVER:"received it",FILLED_OFFER_OWNER:"other side of the trade"};
  var STATE={VALID:"valid",EXPIRED:"expired",NOT_ACCEPTED:"issued, never accepted",NOT_HELD:"not held"};
  function when(t){return t.replace("T"," ").replace(/\.\d+Z$/," UTC");}
  function run(q){
    buttons.forEach(function(b){b.disabled=true;}); out.hidden=true; say(status,"Reading the ledger as it stood then…","busy");
    fetch("/api/v1/domain-proof?"+q)
      .then(function(r){return r.json().then(function(b){return {ok:r.ok,b:b};});})
      .then(function(x){
        if(!x.ok){say(status,x.b.error||"That could not be read.","bad");return;}
        say(status,"");
        var b=x.b, t=TITLE[b.verdict]||TITLE.UNDETERMINED;
        var html='<h2 class="'+t[0]+'">'+esc(t[1])+'</h2><div class="tool-facts">'+
          '<div><b>WHEN</b><span>'+esc(when(b.ledger.closed_at))+'</span></div>'+
          '<div><b>LEDGER</b><span>'+esc(b.ledger.index)+'</span></div>'+
          (b.transaction&&b.transaction.result!=="tesSUCCESS"?'<div><b>NOTE</b><span>This transaction failed on the ledger ('+esc(b.transaction.result)+')</span></div>':'')+
          '</div><div class="tool-scroll"><table class="tool-table"><thead><tr><th>Account</th><th>Answer</th><th>Why</th></tr></thead><tbody>';
        b.accounts.forEach(function(a){
          var o=ONE[a.verdict]||ONE.UNDETERMINED;
          var held=(a.credentials||[]).filter(function(c){return c.status!=="NOT_HELD";}).map(function(c){
            return esc(c.credential_type||c.credential_type_hex)+": "+esc(STATE[c.status]||c.status)+(c.expires_at?", expires "+esc(when(c.expires_at)):"");}).join("<br>");
          html+='<tr><td class="mono" translate="no">'+esc(a.account)+(a.roles?'<br><span class="tool-note">'+a.roles.map(function(r){return esc(ROLE[r]||r);}).join(", ")+'</span>':'')+'</td>'+
            '<td class="'+o[0]+'"><strong>'+esc(o[1])+'</strong></td><td>'+esc(WHY[a.basis]||a.basis)+(held?'<br><span class="tool-note" translate="no">'+held+'</span>':'')+'</td></tr>';
        });
        html+='</tbody></table></div>'+(b.complete?'':'<p class="tool-note"><strong>Not complete</strong>: '+esc(b.transaction.accounts_involved)+' accounts took part and only the first '+esc(b.accounts.length)+' were checked.</p>')+
          '<p class="num" style="margin-top:16px">FINGERPRINT OF THIS RECORD</p><p class="tool-snip" translate="no">'+esc(b.receipt.digest)+'</p>'+
          '<p class="tool-note">Anyone can run the same check and get the same fingerprint.</p>'+
          '<p><a class="btn" href="/api/v1/domain-proof?'+esc(q)+'" download="noshashi-domain-proof.json">Download the full record</a></p>';
        out.innerHTML='<div class="tool-out">'+html+'</div>'; out.hidden=false;
      })
      .catch(function(){say(status,"Could not reach the server. Try again shortly.","bad");})
      .finally(function(){buttons.forEach(function(b){b.disabled=false;});});
  }
  form.addEventListener("submit",function(e){
    e.preventDefault();
    var h=$("dp-tx").value.trim();
    if(!HEX.test(h)){say(status,"A transaction hash is 64 characters, using 0-9 and A-F.","bad");return;}
    run("tx="+h);
  });
  $("dp-real").addEventListener("click",function(){$("dp-tx").value=REAL;run("tx="+REAL);});
  $("dp-one").addEventListener("click",function(){
    var d=$("dp-domain").value.trim(), a=$("dp-account").value.trim(), l=$("dp-ledger").value.trim();
    if(!HEX.test(d)||!ADDRESS.test(a)||!/^\d{1,10}$/.test(l)){say(status,"Fill in all three: the domain ID, an account that starts with r, and a ledger number.","bad");return;}
    run("domain="+d+"&account="+a+"&ledger="+l);
  });
})();
