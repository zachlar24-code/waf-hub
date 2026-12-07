/* WAF Coach's Hub settings. Edit these, then re-upload the folder.
   api: the Supabase Edge Function that stores the Hub.
   buy: Stripe Payment Link URLs. Leave one empty to show "Coming soon" instead of a buy button. */
window.WAF = {
  api: 'https://jgtkawvydhrxjtpvqqfg.supabase.co/functions/v1/waf',
  buy: {
    season: 'https://buy.stripe.com/28E5kD4dpaXaccxbcV4Ja00',
    film: 'https://buy.stripe.com/6oU4gz6lxe9m4K50yh4Ja01',
    pack: 'https://buy.stripe.com/00wfZheS34yM0tP5SB4Ja02'
  }
};
