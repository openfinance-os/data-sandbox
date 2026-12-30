// Phone layout (≤760 px). On a phone the three panes stack, so the persona
// library and the endpoint tree used to sit between the controls and the
// payload, putting the first payload ~1,350 px down the page. Here each of
// them collapses into a one-line disclosure that names the current choice
// ("Customer: Sara … Change"), and the rarely used seed / language controls
// fold behind one toggle. Picking a customer or an endpoint closes the list
// again and brings the payload into view. Desktop is untouched: the toggles
// are display:none above the breakpoint and the classes below have no rules
// there.

export const PHONE_QUERY = '(max-width: 760px)';

// Labels live here, not in shared/i18n.js, so embed.html (which imports
// i18n.js) carries no phone-only strings within its weight budget.
export const PHONE_STRINGS = {
  en: {
    'phone.settings': 'Seed and language',
    'phone.customer': 'Customer',
    'phone.atm': 'ATM',
    'phone.endpoint': 'Endpoint',
    'phone.change': 'Change',
  },
  ar: {
    'phone.settings': 'البذرة واللغة',
    'phone.customer': 'العميل',
    'phone.atm': 'الصراف الآلي',
    'phone.endpoint': 'نقطة النهاية',
    'phone.change': 'تغيير',
  },
};

function translate(doc) {
  const lang = doc.documentElement.lang?.startsWith('ar') ? 'ar' : 'en';
  for (const node of doc.querySelectorAll('[data-phone-i18n]')) {
    const text = PHONE_STRINGS[lang][node.dataset.phoneI18n];
    if (text && node.textContent !== text) node.textContent = text;
  }
}

// The ATM directory has no customer: the first disclosure picks an ATM instead.
export function setPhoneAtm(name, doc = document) {
  const label = doc.querySelector('#phone-persona-toggle .phone-disclosure-label');
  if (label) label.dataset.phoneI18n = name === null ? 'phone.customer' : 'phone.atm';
  const current = doc.getElementById('phone-persona-current');
  if (current && name !== null) current.textContent = name;
  translate(doc);
}

function setOpen(root, cls, toggle, open) {
  root.classList.toggle(cls, open);
  toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function mirrorText(source, target, fallback = '') {
  if (!source || !target) return;
  const sync = () => {
    // Endpoint paths wrap after a slash, never inside a word.
    const parts = (source.textContent.trim() || fallback).split(/(?<=.)(?=\/)/);
    target.replaceChildren(
      ...parts.flatMap((part, i) =>
        i ? [target.ownerDocument.createElement('wbr'), part] : [part],
      ),
    );
  };
  sync();
  new MutationObserver(sync).observe(source, {
    childList: true,
    characterData: true,
    subtree: true,
  });
}

export function initPhoneLayout(doc = document, win = window) {
  const body = doc.body;
  translate(doc);
  new MutationObserver(() => translate(doc)).observe(doc.documentElement, {
    attributes: true,
    attributeFilter: ['lang'],
  });
  const mql = win.matchMedia(PHONE_QUERY);
  const scrollTo = (el) => {
    if (!mql.matches || !el) return;
    const reduce = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  };

  const settings = doc.getElementById('phone-settings-toggle');
  settings?.addEventListener('click', () => {
    setOpen(body, 'phone-settings-open', settings, !body.classList.contains('phone-settings-open'));
  });

  const personaToggle = doc.getElementById('phone-persona-toggle');
  const personaList = doc.getElementById('persona-list');
  mirrorText(
    doc.getElementById('topbar-persona-name'),
    doc.getElementById('phone-persona-current'),
  );
  personaToggle?.addEventListener('click', () => {
    setOpen(
      body,
      'phone-personas-open',
      personaToggle,
      !body.classList.contains('phone-personas-open'),
    );
  });
  personaList?.addEventListener('click', (ev) => {
    const card = ev.target.closest?.('.persona-card, .atm-row');
    // "More about this persona" is a <details> inside the card; opening it
    // must not close the list.
    if (!card || ev.target.closest('details')) return;
    setOpen(body, 'phone-personas-open', personaToggle, false);
    scrollTo(doc.getElementById('three-pane'));
  });

  const navToggle = doc.getElementById('phone-nav-toggle');
  const navTree = doc.getElementById('nav-tree');
  mirrorText(doc.getElementById('endpoint-label'), doc.getElementById('phone-nav-current'));
  navToggle?.addEventListener('click', () => {
    setOpen(body, 'phone-nav-open', navToggle, !body.classList.contains('phone-nav-open'));
  });
  navTree?.addEventListener('click', (ev) => {
    if (!ev.target.closest?.('.nav-endpoint')) return;
    setOpen(body, 'phone-nav-open', navToggle, false);
    scrollTo(doc.querySelector('.payload-area'));
  });
}
