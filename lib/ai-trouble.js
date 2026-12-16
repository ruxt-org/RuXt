'use strict';
// Why an AI could not answer, read from what it printed. "Signed in" does not mean it can work:
// an account without credit, or over its limit, refuses every request.
//   signin — the tool has no working sign-in
//   credit — signed in, but the account has no credit left, needs a paid plan, or reached its usage limit

const SIGN_IN = /authentication required|not authenticated|not signed in|not logged in|please (?:log|sign) ?in|login required|run .{0,20}login|unauthori[sz]ed|invalid api key|401\b/i;
const CREDIT = new RegExp([
  'upgrade your plan', 'add a payment method', 'payment required', '(?:HTTP|status|error)[ :]*402\\b', 'need (?:a |an )?(?:paid|pro) (?:plan|subscription)',
  'usage[ _-]?limit', 'hit your (?:\\w+ )?limit', 'reached your (?:\\w+ ){0,3}limit', 'spend(?:ing)?[ _-]?limit (?:reached|exceeded|hit)', 'out of (?:usage|credits?|tokens)',
  '(?:no|not enough|insufficient|zero)[ _](?:remaining |available |more )?(?:credits?|balance|funds|quota)', 'credit balance is too low', '(?:credits?|quota|balance) (?:is |are |has been |have been )?(?:exhausted|exceeded|used up|depleted)',
  'exceeded your (?:current |monthly |daily )?quota', 'purchase (?:more )?credits', 'free (?:plan|tier|trial)[^\\n]{0,40}(?:limit|ended|expired|over)', 'usage_pricing_required'
].join('|'), 'i');

// "failed" = the run ended with an error or no answer. Without it only a short reply that is itself the refusal counts,
// so an answer that merely talks about limits is never mistaken for one.
function troubleIn(text, { failed = true } = {}) {
  const said = String(text || '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').trim();
  if (!failed) return said.length < 200 && /^(?:(?:\w+)?error:? *)?(?:upgrade your plan to continue|add a payment method to continue|you(?:'|’)?(?:ve| have) (?:hit|reached) your [\w ]*limit|you(?:'|’)?re out of (?:usage|credits)|credit balance is too low)/i.test(said) ? 'credit' : '';
  // Credit first: some tools add "run login" help to every error.
  return CREDIT.test(said) ? 'credit' : SIGN_IN.test(said) ? 'signin' : '';
}

const creditMessage = (name) => `${name} is signed in, but its account has no credit left or has reached its usage limit. Add credit or upgrade the plan in your ${name} account, or choose another AI server in Settings → AI Servers.`;

module.exports = { SIGN_IN, CREDIT, troubleIn, creditMessage };
