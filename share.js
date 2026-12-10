'use strict';
(() => {
  const get = id => document.getElementById(id);
  const form = get('invitation'), status = get('share-status'), result = get('share-result');
  const address = get('round-address'), file = get('terms-file'), consent = get('confirm-public');
  const output = get('share-link'), open = get('open-link'), summary = get('round-summary');
  const isAddress = x => typeof x === 'string' && /^0x[0-9a-fA-F]{40}$/.test(x) && !/^0x0{40}$/.test(x);
  const isDigest = x => typeof x === 'string' && /^0x[0-9a-fA-F]{64}$/.test(x);
  let generation = 0;
  const need = (ok, error) => { if (!ok) throw new Error(error); };
  const reset = () => { generation++; result.hidden = true; output.value = ''; status.textContent = ''; open.removeAttribute('href'); };
  form.addEventListener('input', reset);
  form.addEventListener('change', reset);
  form.addEventListener('submit', async event => {
    event.preventDefault(); reset();
    const attempt = generation;
    try {
      need(location.protocol === 'https:' || (location.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(location.hostname)), 'Run the Sealed Grant portal over HTTPS or on localhost.');
      const contract = address.value.trim().toLowerCase();
      need(isAddress(contract), 'Enter a valid deployed Arc round address.');
      need(consent.checked, 'Confirm that the scope is safe to share publicly.');
      const picked = file.files[0];
      need(picked && picked.size > 0 && picked.size <= 4096, 'Choose the original nonempty terms file (maximum 4 KiB).');
      need(typeof globalThis.SealedGrantPortalCore?.scopeHash === 'function', 'The local verification bundle did not load. No link was created.');
      status.textContent = 'Checking the exact terms and testnet escrow…';
      const raw = new Uint8Array(await picked.arrayBuffer());
      const terms = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(raw);
      need(terms.trim().length > 0, 'The scope cannot be blank.');
      const scope = await SealedGrantPortalCore.scopeHash(terms);
      need(isDigest(scope), 'The terms could not be verified.');
      const link = new URL('portal.html', location.href);
      link.hash = new URLSearchParams({contract, scope:scope.toLowerCase(), terms}).toString();
      need(link.href.length <= 8200, 'These encoded terms are too long for a dependable share link. Do not alter funded terms; use the existing file handoff.');
      const response = await fetch('/api/round?' + new URLSearchParams({contract}), { cache:'no-store', redirect:'error', signal: AbortSignal.timeout(18000) });
      need(response.ok, 'Could not verify the round on Arc testnet. No link was created.');
      const state = await response.json();
      need(state.ok === true && state.chainId === 5042002 && isAddress(state.contract) && state.contract.toLowerCase() === contract && isDigest(state.scope), 'Arc did not return the expected testnet round.');
      need(state.scope.toLowerCase() === scope.toLowerCase(), 'These exact terms do not match the funded round. Do not change line endings or edit the file to force a match.');
      need(state.funded === true && state.done === false && Number.isSafeInteger(state.now) && Number.isSafeInteger(state.cutoff) && state.now < state.cutoff, 'This round is not both funded and open for registrations.');
      need(typeof state.budget === 'string' && /^[1-9][0-9]{0,11}$/.test(state.budget) && Number.isSafeInteger(state.block), 'The escrow or pinned block could not be verified.');
      if (attempt !== generation) return;
      output.value = link.href; open.href = link.href;
      const whole = Number(state.budget) / 1000000;
      summary.textContent = whole.toLocaleString('en', {maximumFractionDigits:6}) + ' test USDC funded · registrations close ' + new Date(state.cutoff * 1000).toISOString().replace('T',' ').replace('.000Z',' UTC') + ' · verified at Arc block ' + state.block + '.';
      status.textContent = 'The funded scope matches. The invitation is ready.';
      result.hidden = false;
    } catch (e) {
      if (attempt !== generation) return;
      status.textContent = e instanceof TypeError ? 'The browser could not verify the scope or reach the portal. No link was created.' : e.message;
    }
  });
  get('copy-link').addEventListener('click', async () => {
    if (result.hidden || !output.value) return;
    try { await navigator.clipboard.writeText(output.value); status.textContent = 'Invitation copied.'; }
    catch { output.focus(); output.select(); status.textContent = 'Select and copy the invitation link.'; }
  });
})();
