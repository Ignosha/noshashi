const el = id => document.getElementById(id);
const callback = chrome.identity.getRedirectURL('x');
el('callback').textContent = callback;
el('draft').value = localStorage.getItem('draft') ?? 'A customer says their XRP deposit is missing. You have the transaction hash. What do you check first?\n\nNOSHASHI helps you compare the amount delivered, destination address, and destination tag. Try the read-only beta: https://www.noshashi.app/';
el('client').value = localStorage.getItem('client') || '';
el('draft').oninput = () => localStorage.setItem('draft', el('draft').value);
let token;
const status = message => { el('status').textContent = message; };
function base64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
el('compose').onclick = () => {
  const text = el('draft').value.trim();
  if (!text) return status('Write a post first.');
  chrome.tabs.create({url:'https://twitter.com/intent/tweet?' + new URLSearchParams({text})});
};
el('connect').onclick = async () => {
  token = undefined;
  el('publish').disabled = true;
  const client = el('client').value.trim();
  if (!client) return status('Enter the public client ID from your X app.');
  el('connect').disabled = true;
  try {
    localStorage.setItem('client', client);
    const verifier = random(), state = random();
    const challenge = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    const params = new URLSearchParams({response_type:'code',client_id:client,redirect_uri:callback,scope:'tweet.read users.read tweet.write',state,code_challenge:challenge,code_challenge_method:'S256'});
    const result = new URL(await chrome.identity.launchWebAuthFlow({url:'https://x.com/i/oauth2/authorize?' + params,interactive:true}));
    if (result.origin + result.pathname !== callback || result.searchParams.get('state') !== state || !result.searchParams.get('code')) throw Error('Authorization was not completed.');
    const response = await fetch('https://api.x.com/2/oauth2/token',{method:'POST',body:new URLSearchParams({grant_type:'authorization_code',client_id:client,redirect_uri:callback,code_verifier:verifier,code:result.searchParams.get('code')})});
    if (!response.ok) throw Error('X declined authorization. Check the client ID and callback.');
    const session = await response.json();
    const me = await fetch('https://api.x.com/2/users/me',{headers:{Authorization:'Bearer '+session.access_token}});
    if (!me.ok) throw Error('X could not verify the account. Check app access and API credits.');
    const username = (await me.json()).data?.username;
    if (username?.toLowerCase() !== 'thenoshashi') throw Error('Choose @theNoshashi when connecting.');
    token = session.access_token;
    el('publish').disabled = false;
    status('Connected to @'+username+'. Review your draft before publishing.');
  } catch (error) { status(error.message); }
  finally { el('connect').disabled = false; }
};
el('publish').onclick = async () => {
  const text = el('draft').value.trim();
  if (!token || !text || el('publish').disabled) return;
  if (!confirm('Publish this exact post to @theNoshashi?\n\n'+text)) return;
  el('publish').disabled = el('connect').disabled = true;
  el('result').hidden = true;
  try {
    const response = await fetch('https://api.x.com/2/tweets',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({text})});
    if (!response.ok) {
      if (response.status === 401) token = undefined;
      if (response.status >= 500) throw Error('Check the account timeline before retrying. Delivery is uncertain.');
      throw Error('X declined the post (HTTP '+response.status+'). Check the draft, authorization and API credits.');
    }
    const id = (await response.json()).data?.id;
    if (!id) throw Error('Check the account timeline before retrying. Delivery is uncertain.');
    el('result').href = 'https://x.com/theNoshashi/status/'+encodeURIComponent(id);
    el('result').hidden = false;
    if (el('draft').value.trim() === text) { el('draft').value=''; localStorage.removeItem('draft'); }
    status('Published.');
  } catch (error) { status(error instanceof TypeError ? 'Connection interrupted. Check the timeline before retrying.' : error.message); }
  finally { el('publish').disabled = !token; el('connect').disabled = false; }
};