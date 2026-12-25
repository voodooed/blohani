/* ============================================================
   LiDAR@IITK — IIT Kanpur
   editor.js — the form-based editor behind editor.html

   Runs entirely in the browser on the user's own computer. It reads
   and writes the files in the "data" folder; it cannot change the
   live website. To offer a new field, add one line to SECTIONS.
   ============================================================ */

(function () {
  'use strict';

  var G = window.GeoLab, str = G.str;
  var FILES = ['team.json', 'publications.json', 'projects.json', 'news.json', 'collaborations.json', 'facilities.json', 'lab.json', 'site.json'];

  /* ============================================================
     WHAT CAN BE EDITED
     f(field name, label, type, options)
     ============================================================ */
  function f(key, label, type, o) { return Object.assign({ key: key, label: label, type: type || 'text' }, o); }
  var MUST = { must: true };
  var LINK = f('link', 'Web link', 'url');
  var WHOLE = function (v) { return /…|\.\.\./.test(v) ? 'Google Scholar shortened this. Please complete it.' : ''; };
  var MAP = function (v) { return G.mapCode(v) ? '' : 'Please paste the text that Google Maps gives under Share, "Embed a map", "Copy HTML".'; };
  var AMOUNT = { check: function (v) { return /^[\d,]{1,9}$/.test(v) ? '' : 'Please type a number.'; } };

  var PERSON = [
    f('photo', 'Photo', 'photo'), f('email', 'Email', 'email'),
    f('linkedin', 'LinkedIn page', 'url'), f('website', 'Personal website', 'url')
  ];
  var NOW = f('affiliation', 'Current position and affiliation', 'text', { tip: 'For example: Assistant Professor, IIT Guwahati' });
  function student(alumni) {
    var a = [f('name', 'Name', 'text', MUST), f('degree', 'Degree', 'degree', MUST), f('status', 'Status', 'status', { plain: true })];
    if (alumni) a.push(f('year', 'Year of graduation', 'year', MUST), NOW);
    a.push(f('topic', 'Thesis or research topic', 'long'));
    if (!alumni) a.push(f('co_guide', 'Co-guide'));
    return a.concat(PERSON);
  }
  function fellows(past) {
    return { label: past ? 'Past' : 'Current', file: 'team.json', path: ['researchers'], past: past, has: function (r) { return G.hasLeft(r || {}) === past; }, main: 'name', sub: past ? ['role', 'affiliation'] : ['role'], add: 'Add fellow or postdoc', order: true,
      empty: past ? '' : 'No fellows or postdocs at the moment, so the Team page leaves this part out. Those who have left are under "Past".',
      hint: (past ? 'The Team page shows the current position as "Now: …". ' : 'When a fellow or postdoc leaves, press "Mark as past". ') + 'If the same name is also under Students and alumni, whatever is empty here is taken from there.',
      fields: [f('name', 'Name', 'text', MUST), f('status', 'Status', 'status', { plain: true }), f('role', 'Position at the lab')].concat(past ? NOW : [], f('topic', 'Research topic', 'long'), PERSON) };
  }
  function papers(path, label, source, sourceLabel) {
    return { label: label, file: 'publications.json', path: [path], main: 'title', sub: ['year', source], sorted: true, add: 'Add', hint: 'Newest year is shown first automatically.',
      fields: [f('title', 'Title', 'long', MUST), f('authors', 'Authors', 'text', { tip: 'For example: Lohani, B., Aryal, J., and Winter, S.', check: WHOLE }), f(source, sourceLabel, 'text', { check: WHOLE }), f('year', 'Year', 'year', { must: true, number: true }), f('doi', 'DOI', 'doi', { tip: 'For example: 10.1016/j.srs.2026.100382. A full doi.org link also works.' })] };
  }
  function partners(path, label) {
    return { label: label, file: 'collaborations.json', path: [path], main: 'name', sub: ['description'], add: 'Add',
      fields: [f('name', 'Name', 'text', MUST), f('description', 'Description', 'long'), LINK, f('persons', 'People', 'people')] };
  }
  function facility(path, label) {
    return { label: label, file: 'facilities.json', path: [path], main: 'name', sub: ['category', 'description'], add: 'Add',
      fields: [f('name', 'Name', 'text', MUST), f('category', 'Category'), f('description', 'Description', 'long'), f('specs', 'Specifications', 'long'), f('image', 'Photo', 'photo'), LINK] };
  }
  function events(path, label) {
    return { label: label, file: 'news.json', path: [path], main: 'title', sub: ['date'], sorted: true, add: 'Add', hint: 'An entry leaves the website by itself once its date has passed.',
      fields: [f('title', 'Title', 'text', MUST), f('date', 'Date', 'date', MUST), f('end_date', 'Last day, if longer than one day', 'date'), f('display_date', 'Date as shown on the website', 'text', { tip: 'Leave empty to show the date above.' }), f('description', 'Description', 'long'), LINK] };
  }
  function texts(file, path, fields, extra) { return Object.assign({ file: file, path: path, object: true, fields: fields }, extra); }
  function heading(prefix, label, noText) {
    var a = [f(prefix + '_title', label + ': heading')];
    if (!noText) a.push(f(prefix + '_text', label + ': text', 'long'));
    return a;
  }
  var TOP = [f('title', 'Page heading'), f('intro', 'Introduction', 'long'), f('picture', 'Your own picture', 'photo', { max: 1600, none: 'Simulated scan', tip: 'Replaces the simulated scan at the top of the page. Use a wide picture with the subject on the right.' })], INVITE = heading('invite', 'Invitation at the bottom');
  var COUNT = 'The word {count} turns into the number of entries by itself.';

  var SECTIONS = [
    { group: 'People', id: 'students', title: 'Students and alumni', page: 'team.html', students: true },
    { id: 'researchers', title: 'Fellows and postdocs', page: 'team.html', tabs: [fellows(false), fellows(true)] },
    { id: 'professor', title: 'Professor', page: 'team.html', tabs: [
      texts('team.json', ['professor'], [f('name', 'Name', 'text', MUST), f('title', 'Position'), f('institution', 'Institution'), f('photo', 'Photo', 'photo'), f('bio', 'Biography', 'long'), f('fellowships', 'Fellowships and honours', 'lines'), f('specializations', 'Areas of specialization', 'lines')], { label: 'Profile', hint: 'Email, phone and office are under Contact details.' }),
      { label: 'Education', file: 'team.json', path: ['professor', 'education'], main: 'degree', sub: ['school', 'year'], add: 'Add degree', order: true,
        fields: [f('degree', 'Degree', 'text', MUST), f('school', 'University'), f('year', 'Year', 'year'), f('note', 'Note')] }] },

    { group: 'Research', id: 'publications', title: 'Publications', page: 'publications.html', tabs: [
      papers('journal', 'Journal papers', 'journal', 'Journal, volume, pages'), papers('conference', 'Conference papers', 'venue', 'Conference and place'),
      { label: 'Patents', file: 'publications.json', path: ['patents'], main: 'title', sub: ['year', 'number'], sorted: true, add: 'Add', fields: [f('title', 'Title', 'long', MUST), f('number', 'Patent or application number'), f('year', 'Year', 'year', { must: true, number: true })] },
      papers('books', 'Books', 'publisher', 'Publisher'),
      texts('publications.json', ['scholar'], [f('link', 'Profile link', 'url'), f('citations', 'Citations', 'text', AMOUNT), f('h_index', 'h-index', 'text', AMOUNT), f('i10_index', 'i10-index', 'text', AMOUNT), f('updated', 'Month of these figures', 'month')], { label: 'Google Scholar', scholar: true, hint: 'Shown at the top of the Publications page. If the figures are empty, only the link is shown.' })] },
    { id: 'projects', title: 'Projects', page: 'projects.html', tabs: [
      { label: 'Projects', file: 'projects.json', path: ['projects'], main: 'title', sub: ['sponsor', 'period', 'status'], sorted: true, add: 'Add project', hint: 'Ongoing projects are shown first, then the most recent. The home page shows the first six.',
        fields: [f('title', 'Title', 'long', MUST), f('sponsor', 'Sponsor'), f('period', 'Period', 'text', { tip: 'For example: 2026–2028', check: function (v) { return !v || G.endYear(v) ? '' : 'Please include a year, for example 2026–2028.'; } }), f('amount', 'Amount', 'text', { tip: 'For example: ₹26.50 Lakh' }), f('status', 'Status', 'choice', { choices: ['ongoing', 'completed'], must: true })] },
      { label: 'National impact', file: 'projects.json', path: ['impact_projects'], strings: true, add: 'Add', order: true },
      { label: 'Companies', file: 'projects.json', path: ['companies'], main: 'name', sub: ['type', 'status'], add: 'Add company', order: true,
        fields: [f('name', 'Name', 'text', MUST), f('type', 'Role', 'choice', { choices: ['Founded', 'Mentored'] }), f('founded', 'Year', 'year', { number: true }), f('description', 'Description', 'long'), f('status', 'Current status', 'text', { tip: 'For example: Active' })] }] },
    { id: 'areas', title: 'Research areas', page: 'research.html', tabs: [
      { label: 'Main areas', file: 'lab.json', path: ['focus_areas'], main: 'title', sub: ['description'], add: 'Add area', order: true, fields: [f('title', 'Title', 'text', MUST), f('description', 'Description', 'long'), f('icon', 'Picture', 'icon'), f('image', 'Your own picture', 'photo', { max: 1200, tip: 'Is shown instead of the picture above. Landscape format fits best.' })] },
      { label: 'Research groups', file: 'lab.json', path: ['research_groups'], main: 'name', sub: ['description'], add: 'Add group', order: true, fields: [f('name', 'Name', 'text', MUST), f('description', 'Description', 'long')] },
      { label: 'Active topics', file: 'lab.json', path: ['research_areas'], strings: true, add: 'Add topic', order: true }] },
    { id: 'facilities', title: 'Facilities', page: 'facilities.html', order: true, tabs: [
      facility('sensors', 'Sensors'), facility('vehicles', 'Vehicles'),
      { label: 'Datasets', file: 'facilities.json', path: ['datasets'], main: 'name', sub: ['access'], add: 'Add dataset', fields: [f('name', 'Name', 'text', MUST), f('description', 'Description', 'long'), f('access', 'Where it is published'), LINK] },
      facility('computing', 'Computing'), facility('platforms', 'Software')] },
    { id: 'collaborations', title: 'Collaborations', page: 'collaborations.html', order: true, tabs: [partners('government', 'Government'), partners('industry', 'Industry'), partners('academic', 'Academic')] },

    { group: 'News', id: 'news', title: 'News and events', page: 'news.html', tabs: [
      { label: 'News', file: 'news.json', path: ['news'], main: 'text', sub: ['date', 'category'], sorted: true, add: 'Add news', hint: 'Newest is shown first automatically.',
        fields: [f('text', 'News', 'long', MUST), f('date', 'Month', 'month', MUST), f('category', 'Category', 'suggest', { choices: ['Achievement', 'Award', 'Publication', 'Patent', 'Industry'], tip: 'A new category gets its own filter button.' }), f('display_date', 'Date as shown on the website', 'text', { tip: 'Leave empty to show the month above.' }), LINK] },
      events('events', 'Events'), events('workshops', 'Workshops')] },

    { group: 'Website', id: 'contact', title: 'Contact details', page: 'contact.html', tabs: [
      texts('site.json', ['contact'], [f('email', 'Email', 'email', MUST), f('phone', 'Phone'), f('office', 'Office address', 'long'), f('map_link', 'Google Maps link', 'url', { tip: 'In Google Maps, click the building, press Share and copy the link. It opens from the Contact page, below the office address.' }), f('map', 'Map', 'text', { tip: 'In Google Maps, click the building, press Share, then "Embed a map" and "Copy HTML". Paste it here. The Contact page then shows this map.', tidy: G.mapCode, check: MAP }), f('hours', 'Office hours', 'long')], { hint: 'Used at the top and bottom of every page, on the Team page and on the Contact page.' })] },
    { id: 'home', title: 'Home page', page: 'index.html', tabs: [
      texts('site.json', ['home'], [f('title', 'Main heading'), f('title_highlight', 'Main heading, continued'), f('intro', 'Introduction', 'long'), f('intro_2', 'Large text below the picture', 'long')]
        .concat(heading('mandate', 'Our mandate'), [f('quote', 'Quote', 'long'), f('quote_by', 'Quote: who said it')], heading('highlights', 'Highlights'), heading('research', 'Research highlights'), heading('projects', 'Featured projects'), heading('collaborations', 'Collaborations'), INVITE), { label: 'Texts', hint: COUNT }),
      texts('site.json', ['home'], [f('picture', 'Your own picture', 'photo', { max: 1920, file: 'home', none: 'Simulated scan', tip: 'A wide picture, best with 1920 pixels or more. The heading covers its left part, so the subject should be on the right.' }), f('picture_caption', 'Caption', 'text', { tip: 'Is shown on the picture. For example: Airborne scan of the campus, 2026' })], { label: 'Main picture', hint: 'The home page starts with a laser scan that visitors can turn, recolour and scan again themselves. A picture of your own replaces it.' }),
      { label: 'Figures', file: 'lab.json', path: ['stats'], main: 'label', sub: ['value'], add: 'Add figure', order: true, hint: 'The row of numbers below the main picture. Up to six fit in one row.', fields: [f('value', 'Figure', 'text', { must: true, tip: 'For example: 25+' }), f('label', 'Label', 'text', MUST)] },
      { label: 'Highlights', file: 'site.json', path: ['home', 'highlights'], main: 'title', sub: ['text'], add: 'Add highlight', order: true, fields: [f('label', 'Short label'), f('title', 'Title', 'text', MUST), f('text', 'Text', 'long')] },
      texts('lab.json', [], [f('description', 'About the lab', 'long')], { label: 'About the lab' })] },
    { id: 'texts', title: 'Other page texts', page: 'research.html', tabs: [
      texts('site.json', ['research_page'], TOP.concat(heading('domains', 'Main areas'), heading('groups', 'Groups'), heading('topics', 'Active topics'), INVITE), { label: 'Research', page: 'research.html', hint: COUNT }),
      texts('site.json', ['projects_page'], TOP.concat(heading('list', 'Projects'), heading('impact', 'National impact'), heading('companies', 'Companies')), { label: 'Projects', page: 'projects.html' }),
      texts('site.json', ['publications_page'], TOP, { label: 'Publications', page: 'publications.html' }),
      texts('site.json', ['team_page'], TOP.concat([f('researchers_title', 'Current fellows and postdocs: heading'), f('past_researchers_title', 'Past fellows and postdocs: heading')], heading('students', 'Students')), { label: 'Team', page: 'team.html' }),
      texts('site.json', ['facilities_page'], TOP.concat(heading('sensors', 'Sensors'), heading('vehicles', 'Vehicles'), heading('datasets', 'Datasets'), heading('computing', 'Computing'), heading('platforms', 'Software')), { label: 'Facilities', page: 'facilities.html' }),
      texts('site.json', ['collaborations_page'], TOP.concat(heading('government', 'Government'), heading('industry', 'Industry'), heading('academic', 'Academic'), INVITE), { label: 'Collaborations', page: 'collaborations.html' }),
      texts('site.json', ['news_page'], TOP.concat(heading('news', 'News', true), heading('events', 'Events'), heading('workshops', 'Workshops'), INVITE), { label: 'News', page: 'news.html' }),
      texts('site.json', ['contact_page'], TOP.concat([f('form_title', 'Message form: heading'), f('form_intro', 'Message form: text', 'long'), f('reply_note', 'Message form: reply time'), f('form_subjects', 'Message form: subjects', 'lines')]), { label: 'Contact', page: 'contact.html' })] },
    { id: 'frame', title: 'Top bar and footer', page: 'index.html', tabs: [
      texts('site.json', ['site'], [f('name', 'Lab name'), f('institute', 'Institute'), f('top_bar', 'Line at the very top'), f('footer_about', 'About text in the footer', 'long'), f('copyright', 'Copyright line')], { label: 'Texts' }),
      { label: 'Footer links', file: 'site.json', path: ['footer_links'], main: 'name', sub: ['link'], add: 'Add link', order: true, fields: [f('name', 'Name', 'text', MUST), f('link', 'Web link', 'url', MUST)] }] },
    { group: 'Help', id: 'backups', title: 'Older versions', backups: true }
  ];

  /* ============================================================
     STATE AND SMALL HELPERS
     ============================================================ */
  var data = {};        // file -> contents being edited
  var onDisk = {};      // file -> exact text last read or written
  var problems = {};    // file -> what was wrong with it
  var snap = {};        // file -> the contents after the last change, as text
  var saved = {};       // file -> the contents when last opened or saved, as text
  var past = [];        // earlier states, for Undo
  var photoNames = null;   // exact names of the files in data/photos
  var folder = null;    // folder handle (Chrome, Edge); null in download mode
  var toDownload = {};  // download mode: photos waiting to be downloaded
  var current = SECTIONS[0], tabIndex = 0, open = null, filter = '';
  var previewWindow = null;
  var $ = function (id) { return document.getElementById(id); };

  function el(tag, props) {
    var e = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === 'on') Object.keys(props.on).forEach(function (ev) { e.addEventListener(ev, props.on[ev]); });
      else if (k in e && k !== 'list') e[k] = props[k];
      else e.setAttribute(k, props[k]);
    });
    for (var i = 2; i < arguments.length; i++) [].concat(arguments[i]).forEach(function (c) { if (c || c === 0) e.append(c); });
    return e;
  }
  function button(label, cls, click, more) { return el('button', Object.assign({ type: 'button', className: 'btn ' + (cls || ''), textContent: label, on: { click: click } }, more)); }

  /* Shows a message and waits for one of the buttons. Resolves to its number, or -1. */
  function ask(title, body, buttons, valid) {
    return new Promise(function (resolve) {
      var d = $('dialog'), answer = -1;
      d.replaceChildren(el('h2', { textContent: title }), el('div', {}, body), el('div', { className: 'acts' }, buttons.map(function (b, k) {
        return button(b, k === buttons.length - 1 ? 'dark' : '', function () { if (valid && k === buttons.length - 1 && !valid()) return; answer = k; d.close(); });
      })));
      d.onclose = function () { resolve(answer); };
      d.showModal();
    });
  }
  function para(t) { return el('p', { textContent: t }); }
  function bullets(list) { return el('ul', {}, list.map(function (t) { return el('li', {}, el('code', { textContent: t })); })); }

  /* Follow a path such as ['professor', 'education'], creating it if needed */
  function reach(tab) {
    var o = data[tab.file];
    tab.path.forEach(function (k, i) {
      var wantList = i === tab.path.length - 1 && !tab.object;
      if (wantList) { if (!Array.isArray(o[k])) o[k] = G.list(o[k]); }
      else if (!o[k] || typeof o[k] !== 'object' || Array.isArray(o[k])) o[k] = {};
      o = o[k];
    });
    return o;
  }

  /* Students are one list in the file; the tabs show parts of it. */
  function tabsOf(section) {
    if (!section.students) return section.tabs || [];
    return G.studentGroups(data['team.json'].students).map(function (g) {
      return { label: g.label, file: 'team.json', path: ['students'], group: g, has: g.has, main: 'name', sub: g.alumni ? ['year', 'affiliation', 'topic'] : ['topic'], sorted: g.alumni, order: !g.alumni, add: 'Add student', fields: student(g.alumni),
        hint: g.alumni ? 'Newest year is shown first automatically. To type the current position of many people quickly, use "Where alumni are now".' : 'When a student finishes, press "Mark as graduated". The entry moves to the alumni by itself.' };
    }).concat({ label: 'Where alumni are now', file: 'team.json', path: ['students'], positions: true, has: function () { return false; }, fields: [],
      hint: 'Type the current position and affiliation next to a name, for example "Assistant Professor, IIT Guwahati", and press Enter for the next person. The Team page shows it as "Now: …". Lines can stay empty.' });
  }

  /* Call after every change. "where" groups typing in one field into one Undo step. */
  function changed(file, where) {
    var now = JSON.stringify(data[file]), last = past[past.length - 1];
    if (now === snap[file]) return;
    if (snap[file] !== undefined && !(where && last && last.where === where)) {
      past.push({ file: file, text: snap[file], where: where, section: current, tab: tabIndex });
      if (past.length > 200) past.shift();
    }
    snap[file] = now;
    showState();
  }
  function undo() {
    var u = past.pop();
    if (!u) return;
    data[u.file] = JSON.parse(u.text); snap[u.file] = u.text;
    current = u.section; tabIndex = u.tab; open = null; filter = '';
    draw();
  }
  function dirtyFiles() { return FILES.filter(function (x) { return data[x] && snap[x] !== saved[x]; }); }
  function showState() {
    var n = dirtyFiles().length;
    $('state').textContent = n ? 'Unsaved changes' : 'No unsaved changes';
    $('btn-save').disabled = !n;
    $('btn-undo').disabled = !past.length;
  }

  /* ============================================================
     CHECKS
     ============================================================ */

  /* Finds the first typing mistake in a JSON file and explains it plainly. */
  G.jsonProblem = function (src) {
    var i = 0, n = src.length;
    if (src[0] === '\uFEFF') i = 1;
    function stop(at, msg) { throw { at: at, msg: msg }; }
    function ws() { while (i < n && /[ \t\r\n]/.test(src[i])) i++; }
    function lastText() { var k = i - 1; while (k > 0 && /\s/.test(src[k])) k--; return k; }
    function string() {
      var s = i++;
      for (; i < n; i++) {
        var c = src[i];
        if (c === '"') { i++; return; }
        if (c === '\n' || c === '\r') stop(s, 'A piece of text is not closed. Each text must start and end with " on the same line.');
        if (c === '\\') { if (!/["\\\/bfnrtu]/.test(src[i + 1])) stop(i, 'A backslash \\ is not allowed here. Use / instead.'); i++; }
        else if (c < ' ') stop(i, 'There is a tab or hidden character inside a text. Replace it with a space.');
      }
      stop(s, 'A piece of text is not closed. Add " at its end.');
    }
    function value() {
      ws();
      var c = src[i];
      if (c === '{') return group('}', true);
      if (c === '[') return group(']', false);
      if (c === '"') return string();
      if (/[\u201C\u201D\u2018\u2019]/.test(c || '')) stop(i, 'Curly quotes are used here. Replace them with straight quotes ".');
      var m = /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)(?![\w.])/.exec(src.slice(i, i + 40));
      if (!m) stop(i, i >= n ? 'The file ends too early. A closing bracket is missing.' : c === ',' || c === '}' || c === ']' ? 'A value is missing here, or there is a comma too many.' : 'Text must be inside straight quotes ".');
      i += m[0].length;
    }
    function group(close, named) {
      i++; ws();
      if (src[i] === close) { i++; return; }
      for (;;) {
        ws();
        if (named) {
          if (/[\u201C\u201D\u2018\u2019]/.test(src[i] || '')) stop(i, 'Curly quotes are used here. Replace them with straight quotes ".');
          if (src[i] !== '"') stop(i, src[i] === '}' ? 'There is a comma too many just before this bracket.' : i >= n ? 'The file ends too early. A closing bracket is missing.' : 'A field name in straight quotes " is expected here.');
          string(); ws();
          if (src[i] !== ':') stop(i, 'A colon : is missing after the field name.');
          i++;
        } else if (src[i] === ']') stop(i, 'There is a comma too many just before this bracket.');
        value(); ws();
        if (src[i] === ',') { i++; continue; }
        if (src[i] === close) { i++; return; }
        if (i >= n) stop(n - 1, 'The file ends too early. A closing ' + close + ' is missing.');
        if (/["{\[]/.test(src[i])) stop(lastText(), 'A comma is missing at the end of this line.');
        stop(i, 'Unexpected character here: ' + src[i]);
      }
    }
    try {
      ws(); value(); ws();
      if (i < n) stop(i, 'There is a bracket or some text too many here.');
      return null;
    } catch (e) {
      if (e.at === undefined) throw e;
      var line = src.slice(0, e.at).split('\n').length;
      return { line: line, message: e.msg, text: (src.split('\n')[line - 1] || '').trim().slice(0, 160) };
    }
  };

  /* Returns a message if a value needs attention, otherwise '' */
  function check(field, v) {
    if (field.type === 'lines' || field.type === 'people') return '';
    var s = str(v);
    if (!s) return field.must ? field.label + ' is needed.' : '';
    if (field.check) return field.check(s);
    if (field.type === 'year' && !/^(19|20)\d{2}$/.test(s)) return 'Please type a year such as 2026.';
    if (field.type === 'url' && !G.url(s)) return 'This does not look like a web address.';
    if (field.type === 'doi' && !G.doi(s)) return 'This does not look like a DOI. It should start with 10.';
    if (field.type === 'email' && !G.email(s)) return 'This does not look like an email address.';
    if ((field.type === 'date' || field.type === 'month') && !G.date(s).key) return 'Please enter a date such as 2026-06.';
    if (field.type === 'choice' && field.choices.indexOf(s) < 0) return 'Please choose one from the list.';
    if (field.type === 'photo') return photoIssue(s);
    return '';
  }
  /* Windows ignores capital letters in file names, the web server does not. */
  function photoIssue(s) {
    var p = G.photo(s), name;
    if (!photoNames || p.indexOf('data/photos/') !== 0) return '';
    name = decodeURI(p).slice(12);
    if (photoNames.indexOf(name) >= 0) return '';
    var near = photoNames.filter(function (n) { return n.toLowerCase() === name.toLowerCase(); })[0];
    return near ? 'The file is called ' + near + '. Capital letters must match, or the photo is missing online.' : 'There is no file called ' + name + ' in data/photos.';
  }
  function twin(tab, item) {
    return !!tab.group && !!str(item.name) && reach(tab).some(function (o) {
      return o !== item && G.bareName(o.name) === G.bareName(item.name) && G.degree(o.degree) === G.degree(item.degree);
    });
  }
  function itemIssues(tab, item) {
    return tab.fields.map(function (x) { return check(x, item[x.key]); }).concat(twin(tab, item) ? TWICE : '').filter(Boolean);
  }
  var TWICE = 'This person is listed twice with the same degree. Please delete one of the two entries.';
  function countIssues(section) {
    if (section.backups || (section.students && !data['team.json'])) return 0;
    return tabsOf(section).reduce(function (n, t) {
      if (!data[t.file] || t.strings) return n;
      if (t.object) return n + t.fields.filter(function (x) { return check(x, reach(t)[x.key]); }).length;
      return n + reach(t).filter(function (o) { return o && typeof o === 'object' && (!t.has || t.has(o)) && itemIssues(t, o).length; }).length;
    }, 0);
  }
  function isBlank(item) {
    return !Object.keys(item).some(function (k) { return Array.isArray(item[k]) ? item[k].length : str(item[k]) !== ''; });
  }

  /* ============================================================
     FORMS
     ============================================================ */
  var counter = 0;

  /* One labelled input. "after" runs whenever the value changes. */
  function fieldBox(tab, item, x, after) {
    var id = 'f' + (++counter), bad = el('div', { className: 'bad' }), input;
    if (x === NOW) item = nowEntry(tab, item);
    function store(v) {
      var before = item[x.key];
      item[x.key] = v;
      if (x.type === 'date' || x.type === 'month') keepShownDate(item, before);
      if (tab.file === 'team.json') alsoUpdate(tab, item, x.key, before);
      changed(tab.file, id); note(); after();
    }
    function note() { bad.textContent = check(x, item[x.key]); bad.hidden = !bad.textContent; }
    var v = item[x.key];

    if (x.type === 'photo') input = photoInput(item, x, id, store);
    else if (x.type === 'status') {
      var fellow = tab.past !== undefined;
      input = el('select', { id: id }, el('option', { value: 'current', textContent: fellow ? 'At the lab' : 'Current student' }), el('option', { value: 'past', textContent: fellow ? 'Past' : 'Alumni' }));
      input.value = (fellow ? G.hasLeft(item) : G.isAlumni(item)) ? 'past' : 'current';
      input.addEventListener('change', function () {
        if (input.value === 'past') { if (fellow) leave(tab, item); else graduate(item); return; }
        item.status = 'current';
        if (!fellow) { delete item.year; delete item.affiliation; }
        changed('team.json'); follow(item);
      });
    } else if (x.type === 'degree') input = degreeInput(item, id);
    else if (x.type === 'people') input = peopleInput(item, x, store);
    else if (x.type === 'icon') input = iconInput(v, id, store);
    else if (x.type === 'choice') {
      var choices = x.choices, now = str(v);
      choices.forEach(function (c) { if (c.toLowerCase() === now.toLowerCase()) now = c; });
      input = el('select', { id: id }, [el('option', { value: '', textContent: 'Choose…' })].concat(choices.map(function (c) { return el('option', { value: c, textContent: c.charAt(0).toUpperCase() + c.slice(1) }); })));
      if (now && choices.indexOf(now) < 0) input.append(el('option', { value: now, textContent: now }));
      input.value = now;
      input.addEventListener('change', function () { store(input.value); });
    } else {
      var long = x.type === 'long' || x.type === 'lines', type = 'text';
      if (x.type === 'month' && (!str(v) || /^\d{4}-\d{2}$/.test(v))) type = 'month';
      if (x.type === 'date' && (!str(v) || /^\d{4}-\d{2}-\d{2}$/.test(v))) type = 'date';
      input = el(long ? 'textarea' : 'input', long ? { id: id } : { id: id, type: type });
      if (type === 'month' && input.type !== 'month') input.placeholder = '2026-06';
      input.value = x.type === 'lines' ? G.list(v).map(str).join('\n') : str(v);
      if (long) input.rows = Math.min(8, Math.max(2, x.type === 'lines' ? G.list(v).length + 1 : Math.ceil(input.value.length / 80)));
      if (x.type === 'suggest') {
        input.setAttribute('list', id + 'l');
        input = el('div', {}, input, el('datalist', { id: id + 'l' }, x.choices.map(function (c) { return el('option', { value: c }); })));
      }
      input.addEventListener('input', function (e) {
        var t = e.target.value;
        if (x.tidy && x.tidy(t)) t = e.target.value = x.tidy(t);
        if (x.type === 'lines') store(t.split('\n').map(function (s) { return s.trim(); }).filter(Boolean));
        else if (x.number && /^\s*\d{4}\s*$/.test(t)) store(Number(t));
        else store(t.replace(/\s*\n\s*/g, ' ').replace(/^\s+/, ''));
      });
    }
    note();
    return el('div', { className: 'field' }, el('label', { htmlFor: id }, x.label + ' ', x.must || x.plain ? '' : el('i', { textContent: x.type === 'lines' ? '(one per line)' : '(optional)' })), input,
      x.tip ? el('div', { className: 'tip', textContent: x.tip }) : '', bad);
  }

  /* If the shown date was just the old date written out, keep it in step. */
  function keepShownDate(item, before) {
    if (str(item.display_date) && str(before) && str(item.display_date) === G.date(before).label) {
      item.display_date = '';
      document.querySelectorAll('.item.open .field').forEach(function (d) {
        if (d.firstChild.textContent.indexOf('Date as shown') === 0) d.querySelector('input').value = '';
      });
    }
  }

  function sameName(a, b) { return !!G.bareName(a) && G.bareName(a) === G.bareName(b); }

  /* The current position of a past fellow is kept in the alumni entry of the same person, if there is one */
  function nowEntry(tab, item) {
    if (tab.path[0] !== 'researchers' || str(item.affiliation)) return item;
    return data['team.json'].students.filter(function (s) { return sameName(s.name, item.name) && G.isAlumni(s); })[0] || item;
  }

  /* A fellow is often also listed as PhD alumnus: keep contacts and current position equal in both entries. */
  function alsoUpdate(tab, item, key, before) {
    if (['photo', 'email', 'linkedin', 'website', 'affiliation'].indexOf(key) < 0) return;
    var t = data['team.json'], fellow = tab.path[0] === 'researchers';
    (fellow ? t.students : tab.path[0] === 'students' ? G.list(t.researchers) : []).forEach(function (o) {
      if (!o || !sameName(o.name, item.name) || str(o[key]) !== str(before)) return;
      if (key === 'affiliation' && (fellow ? !G.isAlumni(o) : !str(before))) return;    // an empty one is taken from the alumni entry anyway
      o[key] = item[key];
    });
  }

  /* ---- Graduating, leaving the lab, changing the degree ---- */
  function nowInput(value) { return el('input', { type: 'text', id: 'g-now', value: str(value), placeholder: NOW.tip }); }
  function nowField(input) { return el('div', { className: 'field' }, el('label', { htmlFor: 'g-now' }, NOW.label + ' ', el('i', { textContent: '(optional, can be added later)' })), input); }

  function leave(tab, item) {
    var entry = nowEntry(tab, item), now = nowInput(entry.affiliation);
    ask('Move ' + (str(item.name) || 'this person') + ' to the past fellows and postdocs?', nowField(now), ['Cancel', 'Move to past']).then(function (a) {
      if (a !== 1) { draw(); return; }
      var before = entry.affiliation;
      item.status = 'past';
      if (now.value.trim() !== str(before)) { entry.affiliation = now.value.trim(); alsoUpdate(tab, entry, 'affiliation', before); }
      changed('team.json'); follow(item);
    });
  }

  function graduate(item) {
    var who = str(item.name) || 'this student';
    var year = el('input', { type: 'text', id: 'g-year', value: String(G.year(item.year) || new Date().getFullYear()) });
    var now = nowInput(item.affiliation);
    var bad = el('div', { className: 'bad' });
    ask('Move ' + who + ' to the ' + G.degree(item.degree) + ' alumni?', [
      el('div', { className: 'field' }, el('label', { htmlFor: 'g-year', textContent: 'Year of graduation' }), year, bad), nowField(now)
    ], ['Cancel', 'Move to alumni'], function () {
      bad.textContent = /^\s*(19|20)\d{2}\s*$/.test(year.value) ? '' : 'Please type a year such as 2026.';
      return !bad.textContent;
    }).then(function (a) {
      if (a !== 1) { draw(); return; }
      item.status = 'alumni'; item.year = year.value.trim(); item.affiliation = now.value.trim();
      changed('team.json'); follow(item);
    });
  }

  /* Open the tab where this person is now */
  function follow(item) {
    var tabs = tabsOf(current);
    tabs.some(function (t, k) { if (t.has(item)) { tabIndex = k; return true; } return false; });
    open = reach(tabs[tabIndex]).indexOf(item); filter = '';
    draw();
    var o = document.querySelector('.item.open');
    if (o) o.scrollIntoView({ block: 'center' });
  }

  function degreeInput(item, id) {
    var names = [];
    G.studentGroups(data['team.json'].students).forEach(function (g) { if (names.indexOf(g.degree) < 0) names.push(g.degree); });
    var sel = el('select', { id: id }, names.map(function (n) { return el('option', { value: n, textContent: n }); }).concat(el('option', { value: '+', textContent: 'Another…' })));
    sel.value = G.degree(item.degree);
    sel.addEventListener('change', function () {
      if (sel.value !== '+') { item.degree = sel.value; changed('team.json'); follow(item); return; }
      var inp = el('input', { type: 'text', id: 'new-degree', placeholder: 'For example: Intern' });
      ask('Another degree or group', [el('div', { className: 'field' }, el('label', { htmlFor: 'new-degree', textContent: 'Name' }), inp, el('div', { className: 'tip', textContent: 'It gets its own tab on the Team page.' }))], ['Cancel', 'Use']).then(function (a) {
        if (a === 1 && inp.value.trim()) { item.degree = G.degree(inp.value); changed('team.json'); follow(item); } else draw();
      });
    });
    return sel;
  }

  function peopleInput(item, x, store) {
    var box = el('div');
    function draw() {
      var list = G.items(item[x.key], 'name');
      box.replaceChildren.apply(box, list.map(function (p, k) {
        function inp(key, ph) { return el('input', { type: 'text', value: str(p[key]), placeholder: ph, 'aria-label': ph, on: { input: function (e) { p[key] = e.target.value; store(list); } } }); }
        return el('div', { className: 'person' }, inp('name', 'Name'), inp('link', 'Web link (optional)'), button('Remove', 'small danger', function () { list.splice(k, 1); store(list); draw(); }));
      }).concat(button('Add person', 'small', function () { list.push({ name: 'New person', link: '' }); store(list); draw(); var i = box.querySelectorAll('.person:last-of-type input'); i[0].focus(); i[0].select(); })));
    }
    draw();
    return box;
  }

  /* ---- Picture of a research area: a scan that comes with the website, or an icon ---- */
  var SCANS = { 'car': 'Street, scanned from a car', 'brain': 'Buildings and trees, classified', 'leaf': 'Trees, seen from the side', 'tree-pine': 'Forest', 'city': 'City', 'drone': 'Road and orchard from above', 'industry': 'Factory', 'water': 'River', 'map': 'Campus from above' };
  function iconInput(v, id, store) {
    function options(keys, names) { return keys.map(function (k) { return el('option', { value: k, textContent: (names && names[k]) || k.charAt(0).toUpperCase() + k.slice(1) }); }); }
    var now = str(v).toLowerCase(), pic = el('span', { className: 'area-pic' });
    var sel = el('select', { id: id }, el('option', { value: '', textContent: 'Choose…' }), el('optgroup', { label: 'Simulated scans' }, options(Object.keys(SCANS), SCANS)),
      el('optgroup', { label: 'Simple drawings' }, options(Object.keys(G.icons).filter(function (k) { return !G.scan(k); }))));
    if (now && !Array.prototype.some.call(sel.options, function (o) { return o.value === now; })) sel.append(options([now])[0]);
    sel.value = now;
    function draw() { var s = G.scan(sel.value); pic.innerHTML = s ? '<img src="' + s + '" alt="">' : G.svgIcon(sel.value); }
    sel.addEventListener('change', function () { draw(); store(sel.value); });
    draw();
    return el('div', { className: 'photo' }, pic, sel);
  }

  /* ---- Photos: shrunk, given a safe name and stored in data/photos ---- */
  function photoInput(item, x, id, store) {
    var box = el('div', { className: 'photo' + (x.max ? ' wide' : '') });
    var pick = el('input', { type: 'file', id: id, accept: 'image/jpeg,image/png,image/webp', hidden: true, on: { change: function () { if (pick.files[0]) use(pick.files[0]); pick.value = ''; } } });
    var word = x.max ? 'picture' : 'photo';
    function show(url) {
      var v = str(item[x.key]);
      box.replaceChildren(el('span', { className: 'none', textContent: v ? '' : x.none || 'No ' + word }), button((v ? 'Change ' : 'Choose ') + word, 'small', function () { pick.click(); }),
        v ? button('Remove', 'small danger', function () { store(''); show(); }) : '', pick);
      if (v) photoUrl(v).then(function (u) {
        if (u || url) box.replaceChild(el('img', { src: url || u, alt: '' }), box.firstChild);
        else box.firstChild.textContent = 'Photo file not found';
      });
    }
    function use(file) {
      shrink(file, x.max || 900).then(function (blob) {
        var base = (x.file || str(item.name) || str(item.title) || word).toLowerCase().replace(/^(?:(?:dr|prof)\.?\s+)+/, '').normalize('NFD').replace(/[\u0300-\u036f'\u2019.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'photo';
        var name = base + '-' + stamp().replace(/\D/g, '').slice(2, 14) + '.jpg';
        return savePhoto(name, blob).then(function () { store('data/photos/' + name); show(URL.createObjectURL(blob)); });
      }).catch(function (e) {
        console.error(e);
        ask('This photo could not be used', [para('Please use a JPG or PNG picture. iPhone photos in HEIC format need to be converted to JPG first.')], ['OK']);
      });
    }
    show();
    return box;
  }
  function shrink(file, max) {
    return new Promise(function (ok, no) {
      var img = new Image(), u = URL.createObjectURL(file);
      img.onerror = no;
      img.onload = function () {
        var k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = el('canvas');
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(u);
        c.toBlob(function (b) { if (b) ok(b); else no(new Error('no image')); }, 'image/jpeg', 0.88);
      };
      img.src = u;
    });
  }

  /* ============================================================
     DRAWING THE SCREEN
     ============================================================ */
  function drawNav() {
    var kids = [];
    SECTIONS.forEach(function (s) {
      if (s.group) kids.push(el('h2', { textContent: s.group }));
      var n = countIssues(s);
      kids.push(el('button', { type: 'button', className: s === current ? 'on' : '', textContent: s.title + (n ? ' (' + n + ' to check)' : ''), on: { click: function () { current = s; tabIndex = 0; open = null; filter = ''; draw(); window.scrollTo(0, 0); } } }));
    });
    $('nav').replaceChildren.apply($('nav'), kids);
  }

  function drawNotes() {
    $('notes').replaceChildren.apply($('notes'), FILES.filter(function (x) { return problems[x]; }).map(function (x) {
      var p = problems[x];
      if (!data[x]) return el('div', { className: 'note bad' }, el('b', { textContent: 'data/' + x + ' could not be read. ' }), p.message + ' Open "Older versions" to bring back an earlier copy.');
      return el('div', { className: 'note warn' }, el('b', { textContent: 'data/' + x + ' has a typing mistake on line ' + p.line + '. ' }), p.message,
        el('pre', { textContent: p.text }), p.lost ? el('p', { style: 'margin-top:8px;font-weight:600', textContent: 'About ' + p.lost + ' field(s) could not be read. Compare with an earlier copy under "Older versions" before saving.' }) : '', el('p', { style: 'margin-top:8px', textContent: 'The editor has repaired it. Please check that nothing is missing, then press Save to keep the repaired version.' }));
    }));
  }

  function draw() {
    drawNav(); drawNotes(); showState();
    var main = $('main'), out = [el('h2', { textContent: current.title })];
    if (current.backups) { main.replaceChildren.apply(main, out); drawBackups(main); return; }
    var missing = current.students ? !data['team.json'] : false;
    var tabs = missing ? [] : tabsOf(current), tab = tabs[tabIndex] || tabs[0];
    if (missing || !data[tab.file]) {
      out.push(el('p', { className: 'empty', textContent: 'This part cannot be edited until its file has been restored.' }));
      main.replaceChildren.apply(main, out); return;
    }
    if (tab.hint) out.push(el('p', { className: 'hint', textContent: tab.hint }));
    if (tabs.length > 1) out.push(el('div', { className: 'tabs' }, tabs.map(function (t, k) {
      return el('button', { type: 'button', className: t === tab ? 'on' : '', textContent: t.label, on: { click: function () { tabIndex = k; open = null; filter = ''; draw(); } } });
    })));
    main.replaceChildren.apply(main, out);

    if (tab.object) {
      var o = reach(tab);
      if (tab.scholar) main.append(scholarBox(o));
      main.append(el('div', { className: 'form plain' }, tab.fields.map(function (x) { return fieldBox(tab, o, x, function () {}); })));
      return;
    }
    if (tab.positions) drawPositions(main, tab); else drawList(main, tab);
  }

  /* Where alumni are now: one line for each person, in the order of the Team page.
     Two entries with the same name (M.Tech, then PhD) are one person, unless their positions differ. */
  function drawPositions(main, tab) {
    var people = [], inputs = [], onlyEmpty = el('input', { type: 'checkbox', on: { change: rows } }), count = el('span', { role: 'status' }), box = el('div', { className: 'form plain' });
    function place(p) { return p.map(function (s) { return str(s.affiliation); }).filter(Boolean)[0] || ''; }
    G.studentGroups(reach(tab)).filter(function (g) { return g.alumni; }).forEach(function (g) {
      G.newestFirst(g.members, function (s) { return G.year(s.year) || 9999; }).forEach(function (s) {
        var known = people.filter(function (p) { return sameName(p[0].name, s.name) && (!place(p) || !str(s.affiliation) || place(p) === str(s.affiliation)); })[0];
        if (known) known.push(s); else if (str(s.name)) people.push([s]);
      });
    });
    var search = el('input', { type: 'search', placeholder: 'Search', 'aria-label': 'Search', value: filter, on: { input: function () { filter = search.value; rows(); } } });
    main.append(el('div', { className: 'tools' }, search, el('label', { className: 'tick' }, onlyEmpty, 'Only those without an entry'), count), box);

    function total() { count.textContent = people.filter(place).length + ' of ' + people.length + ' have an entry'; }
    function rows() {
      var words = filter.toLowerCase().split(/\s+/).filter(Boolean);
      inputs = [];
      box.replaceChildren.apply(box, people.filter(function (p) {
        var all = [p[0].name, place(p)].concat(p.map(when)).join(' ').toLowerCase();
        return !(onlyEmpty.checked && place(p)) && words.every(function (w) { return all.indexOf(w) >= 0; });
      }).map(line));
      if (!inputs.length) box.append(el('p', { className: 'empty', textContent: people.length ? 'Nothing found.' : 'No alumni yet.' }));
      total();
    }
    function when(s) { return (G.degree(s.degree) + ' ' + str(s.year)).trim(); }
    function line(p) {
      var id = 'f' + (++counter), name = str(p[0].name), page = p.map(function (s) { return G.url(s.linkedin); }).filter(Boolean)[0];
      var input = el('input', { type: 'text', id: id, value: place(p), on: {
        input: function () {
          var before = place(p), v = input.value.replace(/^\s+/, '');
          p.forEach(function (s) { s.affiliation = v; });
          alsoUpdate(tab, p[0], 'affiliation', before);
          changed('team.json', id); total();
        },
        keydown: function (e) { var next = inputs[inputs.indexOf(input) + 1]; if (e.key === 'Enter' && next) { e.preventDefault(); next.focus(); next.select(); } }
      } });
      inputs.push(input);
      return el('div', { className: 'place' }, el('label', { htmlFor: id }, el('b', { textContent: name }), el('small', { textContent: p.map(when).join(', ') })), input,
        el('a', { href: page || 'https://www.google.com/search?q=' + encodeURIComponent(name + ' IIT Kanpur LinkedIn'), target: '_blank', rel: 'noopener noreferrer', textContent: page ? 'LinkedIn' : 'Search the web', 'aria-label': (page ? 'LinkedIn page of ' : 'Search the web for ') + name }));
    }
    rows();
  }

  function drawList(main, tab) {
    var list = reach(tab), ordered = tab.order || current.order;
    var search = el('input', { type: 'search', placeholder: 'Search', 'aria-label': 'Search', value: filter, on: { input: function () { filter = search.value; rows(); } } });
    var holder = el('div');
    main.append(el('div', { className: 'tools' }, button(tab.add || 'Add', 'dark', add), mine().length > 8 ? search : ''), holder);
    /* Positions in the file that belong to this tab */
    function mine() {
      var idx = list.map(function (x, k) { return k; }).filter(function (k) { return !tab.has || tab.has(list[k]); });
      return tab.group && tab.group.alumni ? G.newestFirst(idx, function (k) { return G.year(list[k].year) || 9999; }) : idx;
    }

    function add() {
      var item = tab.strings ? '' : {};
      if (!tab.strings) tab.fields.forEach(function (x) { if (x.type !== 'people' && x.key !== 'display_date' && x.key !== 'end_date') item[x.key] = ''; });
      if (tab.path[0] === 'projects') item.status = 'ongoing';
      if (tab.group) { item.degree = tab.group.degree; item.status = tab.group.alumni ? 'alumni' : 'current'; }
      if (tab.past !== undefined) item.status = tab.past ? 'past' : 'current';
      if (tab.fields && tab.fields.some(function (x) { return x.type === 'year' && x.must; })) item.year = new Date().getFullYear();
      if (tab.sorted) { list.unshift(item); open = 0; } else { list.push(item); open = list.length - 1; }
      filter = ''; search.value = ''; changed(tab.file); rows();
      var first = holder.querySelector('.item.open input, .item.open textarea');
      if (first) { first.focus(); first.scrollIntoView({ block: 'center' }); }
    }

    function rows() {
      var words = filter.toLowerCase().split(/\s+/).filter(Boolean), idx = mine();
      var kids = idx.map(function (k) {
        var item = list[k];
        if (words.length) { var all = (tab.strings ? str(item) : Object.values(item || {}).map(str).join(' ')).toLowerCase(); if (!words.every(function (w) { return all.indexOf(w) >= 0; })) return null; }
        return row(item, k, idx);
      }).filter(Boolean);
      holder.replaceChildren.apply(holder, kids.length ? kids : [el('p', { className: 'empty', textContent: words.length ? 'Nothing found.' : tab.empty || 'No entries yet.' })]);
    }

    function row(item, k, idx) {
      if (!tab.strings && (!item || typeof item !== 'object')) { var fix = {}; fix[tab.main] = str(item); item = list[k] = fix; }
      var name = el('button', { type: 'button', className: 'name', 'aria-expanded': String(open === k), on: { click: function () { open = open === k ? null : k; rows(); } } });
      var flag = el('span', { className: 'flag' });
      function title() {
        var main = tab.strings ? str(list[k]) : str(item[tab.main]);
        name.replaceChildren(el('b', { textContent: main || 'New entry' }), tab.strings ? '' : el('small', { textContent: tab.sub.map(function (s) { return str((s === NOW.key ? nowEntry(tab, item) : item)[s]).slice(0, 110); }).filter(Boolean).join(' · ') }));
        var issues = tab.strings ? (main ? [] : ['Empty']) : itemIssues(tab, item);
        flag.hidden = !issues.length; flag.textContent = 'Check'; flag.title = issues.join(' ');
        if (!issues.length && item.date !== undefined && tab.path[0] !== 'news' && G.isPast(item)) { flag.hidden = false; flag.textContent = 'Past, not shown'; }
      }
      title();
      function move(d) { return function () { var j = idx[idx.indexOf(k) + d]; if (j === undefined) return; var t = list[k]; list[k] = list[j]; list[j] = t; open = open === k ? j : open === j ? k : open; changed(tab.file); rows(); }; }
      var box = el('div', { className: 'item' + (open === k ? ' open' : '') }, el('div', { className: 'row' }, name, flag,
        ordered && !filter ? [button('↑', 'small', move(-1), { 'aria-label': 'Move up', disabled: k === idx[0] }), button('↓', 'small', move(1), { 'aria-label': 'Move down', disabled: k === idx[idx.length - 1] })] : '',
        tab.group && !tab.group.alumni && str(item.name) ? button('Mark as graduated', 'small', function () { graduate(item); }) : '',
        tab.past === false && str(item.name) ? button('Mark as past', 'small', function () { leave(tab, item); }) : '',
        button('Delete', 'small danger', function () {
          var what = tab.strings ? str(list[k]) : str(item[tab.main]);
          var go = function () { list.splice(k, 1); open = null; changed(tab.file); draw(); };
          if (!what) return go();
          ask('Delete this entry?', [para(what)], ['Delete', 'Keep']).then(function (a) { if (a === 0) go(); });
        })));
      if (open === k) {
        var form = el('div', { className: 'form' });
        if (tab.strings) {
          var ta = el('textarea', { value: str(item), 'aria-label': 'Text', on: { input: function () { list[k] = ta.value.replace(/\s*\n\s*/g, ' '); changed(tab.file, 'text' + k); title(); } } });
          form.append(el('div', { className: 'field' }, ta));
        } else {
          if (twin(tab, item)) form.append(el('div', { className: 'note warn', style: 'margin:12px 0 0', textContent: TWICE }));
          tab.fields.forEach(function (x) { form.append(fieldBox(tab, item, x, title)); });
        }
        box.append(form);
      }
      return box;
    }
    rows();
  }

  /* ============================================================
     GOOGLE SCHOLAR
     Google does not let a website read a profile by itself. The user
     copies the profile page; the editor finds what is new on it.
     ============================================================ */
  var KINDS = { journal: ['Journal paper', 'journal'], conference: ['Conference paper', 'venue'], books: ['Book', 'publisher'], patents: ['Patent', 'number'] };
  var copied = null;    // what was found on the last pasted profile page

  /* Copied page -> { figures, papers }. Uses the table; if there is none, the plain text. */
  function readScholar(html, text) {
    var out = { figures: {}, papers: [] }, NAMES = { 'citations': 'citations', 'h-index': 'h_index', 'i10-index': 'i10_index' };
    function clean(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
    function figure(cells) {
      var k = NAMES[clean(cells[0]).toLowerCase()], n = clean(cells[1]);
      if (k && /^\d+$/.test(n) && !(k in out.figures)) out.figures[k] = Number(n);
      return !!k;
    }
    function paper(title, authors, venue, year) {
      year = G.year(year);
      if (clean(title)) out.papers.push({ title: clean(title), authors: clean(authors), venue: clean(venue).replace(/,?\s*(?:19|20)\d{2}$/, function (y) { return Number(y.slice(-4)) === year ? '' : y; }), year: year });
    }
    new DOMParser().parseFromString(html || '', 'text/html').querySelectorAll('tr').forEach(function (tr) {
      var cells = Array.prototype.slice.call(tr.children), main = cells.filter(function (c) { return c.querySelector('a') && c.querySelector('div'); })[0];
      figure(cells.map(function (c) { return c.textContent; }));
      var lines = main ? main.querySelectorAll('div') : [], last = cells.length ? clean(cells[cells.length - 1].textContent) : '';
      if (!main || cells[cells.length - 1] === main || (last && !G.year(last))) return;    // no paper, or the heading row
      paper(main.querySelector('a').textContent, lines[0].textContent, lines[1] && lines[1].textContent, last);
    });
    if (out.papers.length) return out;
    var before = [];
    String(text || '').split(/\r?\n/).forEach(function (line) {
      if (figure(line.split('\t'))) return;
      var end = /^(?:(.*)\t)?\d*\*?\t((?:19|20)\d{2})$/.exec(line);    // "cited by" and year close an entry
      if (clean(end ? end[1] : line)) before.push(end ? end[1] : line);
      if (!end) return;
      var b = before.slice(-3); before = [];
      paper(b[0], b[1], b[2], end[2]);
    });
    return out;
  }

  /* How alike two titles are, 0 to 1. Versions of the same paper score above 0.8. */
  function letters(s) { return str(s).toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, ''); }
  function alike(a, b) {
    if (Math.min(a.length, b.length) > 25 && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0)) return 1;
    var pairs = {}, hit = 0, i, p;
    for (i = 0; i < a.length - 1; i++) { p = a.substr(i, 2); pairs[p] = (pairs[p] || 0) + 1; }
    for (i = 0; i < b.length - 1; i++) { p = b.substr(i, 2); if (pairs[p] > 0) { pairs[p]--; hit++; } }
    return 2 * hit / Math.max(1, a.length + b.length - 2);
  }

  /* "AK Singh, B Lohani" -> "Singh, A. K., and Lohani, B." */
  function authorNames(s) {
    var list = s.split(/\s*,\s*/).filter(Boolean).map(function (a) {
      var m = /^([A-Z]{1,4})\s+(.+)$/.exec(a);
      return m ? m[2] + ', ' + m[1].split('').join('. ') + '.' : a.replace(/^\.\.\.$/, '…');
    });
    return list.length < 2 || list[list.length - 1] === '…' ? list.join(', ') : list.slice(0, -1).join(', ') + ', and ' + list[list.length - 1];
  }

  function scholarBox(o) {
    var pubs = data['publications.json'], link = G.url(o.link), rows = [], bad = el('div', { className: 'bad', role: 'alert' });
    function pasted(e) {
      e.preventDefault();
      var got = readScholar(e.clipboardData.getData('text/html'), e.clipboardData.getData('text/plain'));
      var owner = str(((data['team.json'] || {}).professor || {}).name), family = owner.split(' ').pop().toLowerCase();
      var own = got.papers.filter(function (p) { return p.authors.toLowerCase().indexOf(family) >= 0; }).length;
      if (!got.papers.length) { bad.textContent = 'No papers were found in what you pasted. On the Google Scholar profile press Ctrl+A, then Ctrl+C, and paste again.'; return; }
      if (own < got.papers.length / 2) { bad.textContent = 'This does not look like the profile of ' + owner + '. Nothing was changed.'; return; }
      Object.keys(got.figures).forEach(function (k) { o[k] = got.figures[k]; });
      var full = Object.keys(got.figures).length === 3;
      if (full) o.updated = stamp().slice(0, 7);
      copied = { papers: got.papers, note: full ? 'Figures updated: ' + o.citations + ' citations, h-index ' + o.h_index + ', i10-index ' + o.i10_index + '.' : 'The citation figures were not on the copied page, so they were left as they are.' };
      changed('publications.json'); draw();
    }
    function add() {
      var picked = rows.filter(function (r) { return r.tick.checked; }), short = 0;
      if (!picked.length) { bad.textContent = 'Please tick at least one paper.'; return; }
      picked.forEach(function (r) {
        var p = r.paper, kind = r.kind.value, list = pubs[kind] = G.list(pubs[kind]);
        var item = { year: p.year || '', authors: authorNames(p.authors), title: p.title };
        item[KINDS[kind][1]] = p.venue;
        if (kind === 'patents') delete item.authors; else item.doi = '';
        if (WHOLE(item.authors) || WHOLE(p.venue)) short++;
        var at = list.findIndex(function (x) { return G.year(x.year) <= p.year; });
        list.splice(at < 0 ? list.length : at, 0, item);
      });
      copied.note = (picked.length === 1 ? '1 paper' : picked.length + ' papers') + ' added.' + (short ? ' Google shortened some names in ' + short + ' of them. Please complete the entries marked "Check".' : '');
      changed('publications.json'); draw();
    }

    var paste = el('textarea', { id: 'gs-paste', rows: 2, placeholder: 'Click here and press Ctrl+V', on: { paste: pasted, input: function () { paste.value = ''; } } });
    var box = el('div', { className: 'form plain scholar' }, el('h3', { textContent: 'Get new papers and figures from Google Scholar' }),
      el('ol', {},
        el('li', {}, link ? el('a', { href: link + (link.indexOf('?') < 0 ? '?' : '&') + 'view_op=list_works&sortby=pubdate&pagesize=100', target: '_blank', rel: 'noopener', textContent: 'Open the Google Scholar profile' }) : 'Enter the profile link below, then open it', '. The newest 100 papers are listed first. For older ones press "Show more" at the bottom of that page.'),
        el('li', { textContent: 'On that page press Ctrl+A, then Ctrl+C.' }),
        el('li', { textContent: 'Come back, click in this box and press Ctrl+V.' })),
      el('label', { htmlFor: 'gs-paste', className: 'sr', textContent: 'Copied Google Scholar page' }), paste, bad);
    if (!copied) return box;

    if (copied.note) { box.append(el('div', { className: 'note ok', role: 'status', textContent: copied.note })); copied.note = ''; }
    var known = Object.keys(KINDS).reduce(function (all, k) { return all.concat(G.items(pubs[k], 'title').map(function (p) { return letters(p.title); })); }, []);
    var fresh = copied.papers.filter(function (p) { var t = letters(p.title); return !known.some(function (k) { return alike(t, k) > 0.77; }); });
    box.append(el('p', { textContent: copied.papers.length + ' papers read. ' + (fresh.length ? 'These ' + fresh.length + ' are not on the website yet. Tick the ones to add:' : 'All of them are already on the website.') }));
    fresh.forEach(function (p) {
      var tick = el('input', { type: 'checkbox' }), guess = /patent/i.test(p.venue) ? 'patents' : /conference|congress|symposium|workshop|meeting|proceedings|archives|\barch\b/i.test(p.venue) ? 'conference' : 'journal';
      var kind = el('select', { 'aria-label': 'Kind of publication' }, Object.keys(KINDS).map(function (k) { return el('option', { value: k, textContent: KINDS[k][0] }); }));
      kind.value = guess;
      rows.push({ paper: p, tick: tick, kind: kind });
      box.append(el('div', { className: 'pick' }, el('label', {}, tick, el('span', {}, el('b', { textContent: p.title }), el('small', { textContent: [p.year || '', p.authors, p.venue].filter(Boolean).join(' · ') }))), kind));
    });
    if (fresh.length) box.append(el('div', { className: 'tools', style: 'margin:14px 0 0' }, button('Add ticked papers', 'dark', add)));
    return box;
  }

  /* ============================================================
     FILES
     ============================================================ */
  var downloads = {};   // download mode: file name -> File chosen by the user

  function readBuffer(path) {
    if (!folder) {
      var got = downloads[path];
      return got ? got.arrayBuffer() : Promise.reject(new Error('missing'));
    }
    var parts = path.split('/'), name = parts.pop();
    return parts.reduce(function (p, d) { return p.then(function (h) { return h.getDirectoryHandle(d); }); }, Promise.resolve(folder))
      .then(function (h) { return h.getFileHandle(name); }).then(function (h) { return h.getFile(); }).then(function (x) { return x.arrayBuffer(); });
  }
  function readText(path) { return readBuffer(path).then(G.decode); }

  function write(path, content) {
    var parts = path.split('/'), name = parts.pop();
    return parts.reduce(function (p, d) { return p.then(function (h) { return h.getDirectoryHandle(d, { create: true }); }); }, Promise.resolve(folder))
      .then(function (h) { return h.getFileHandle(name, { create: true }); }).then(function (h) { return h.createWritable(); })
      .then(function (w) { return w.write(content).then(function () { return w.close(); }); });
  }
  function download(name, content) {
    var a = el('a', { href: URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type: 'application/json' })), download: name });
    document.body.append(a); a.click(); a.remove();
  }

  function photoUrl(v) {
    var p = G.photo(v);
    if (!p || /^https?:/i.test(p)) return Promise.resolve(p);
    p = decodeURI(p);
    if (toDownload[p]) return Promise.resolve(URL.createObjectURL(toDownload[p]));
    return readBuffer(p).then(function (b) { return URL.createObjectURL(new Blob([b])); }, function () { return ''; });
  }
  function savePhoto(name, blob) {
    var path = 'data/photos/' + name;
    if (!folder) { toDownload[path] = blob; return Promise.resolve(); }
    return write(path, blob).then(function () { if (photoNames) photoNames.push(name); remember([path]); });
  }

  function stamp() {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + '-' + p(d.getMinutes()) + '-' + p(d.getSeconds());
  }

  /* Files saved but not yet confirmed as uploaded; survives closing the browser */
  function waiting() { try { return JSON.parse(localStorage.getItem('labUpload')) || []; } catch (e) { return []; } }
  function remember(files) {
    var all = waiting();
    files.forEach(function (x) { if (all.indexOf(x) < 0) all.push(x); });
    try { localStorage.setItem('labUpload', JSON.stringify(all)); } catch (e) { /* not available */ }
    return all;
  }

  function countFields(v) {
    if (Array.isArray(v)) return v.reduce(function (n, x) { return n + countFields(x); }, 0);
    if (!v || typeof v !== 'object') return 0;
    return Object.keys(v).reduce(function (n, k) { return n + 1 + countFields(v[k]); }, 0);
  }

  /* File text -> contents to edit */
  function prepare(file, text) {
    var d = G.tidyKeys(G.parse(text));
    if (!d || typeof d !== 'object' || Array.isArray(d) || !Object.keys(d).length) throw new Error('empty');
    if (file === 'team.json') d.students = G.flatStudents(d.students);
    return d;
  }

  function listPhotos() {
    if (!folder) {
      photoNames = Object.keys(downloads).filter(function (p) { return p.indexOf('data/photos/') === 0; }).map(function (p) { return p.slice(12); });
      return Promise.resolve();
    }
    return folder.getDirectoryHandle('data').then(function (h) { return h.getDirectoryHandle('photos'); }).then(async function (h) {
      var names = [];
      for await (var n of h.keys()) names.push(n);
      photoNames = names;
    }).catch(function () { photoNames = null; });
  }

  function loadAll() {
    return Promise.all(FILES.map(function (x) {
      return readText('data/' + x).then(function (t) {
        onDisk[x] = t; problems[x] = null;
        var p = G.jsonProblem(t);
        try {
          data[x] = prepare(x, t);
          snap[x] = JSON.stringify(data[x]);
          saved[x] = p ? null : snap[x];     // a repaired file still has to be saved
          if (p) {
            var seen = (t.match(/["\u201C\u201D][A-Za-z_][\w ]{0,30}["\u201C\u201D]\s*:/g) || []).length;
            p.lost = Math.max(0, seen - countFields(G.tidyKeys(G.parse(t))));
            problems[x] = p;
          }
        } catch (e) { data[x] = null; problems[x] = { message: p ? p.message : 'The file is empty.' }; }
      }, function () { data[x] = null; onDisk[x] = null; problems[x] = { message: 'The file is missing.' }; });
    })).then(listPhotos).then(function () { return FILES.some(function (x) { return onDisk[x] !== null; }); });
  }

  function opened(ok, folderName) {
    if (!ok) {
      $('start-note').replaceChildren(el('div', { className: 'note bad', textContent: 'That is not the website folder. Please choose the folder that contains index.html and a folder called "data".' }));
      folder = null; return;
    }
    $('start').hidden = true; $('layout').hidden = false; $('btn-save').hidden = $('btn-preview').hidden = $('btn-undo').hidden = false;
    if (!folder) $('btn-save').textContent = 'Download changes';
    draw();
    var here = decodeURIComponent(location.pathname).split('/').slice(-2)[0];
    if (location.protocol === 'file:' && folderName && here && here !== folderName) {
      ask('Is this the right folder?', [para('This editor is inside the folder "' + here + '", but you opened "' + folderName + '". Preview may show the wrong photos. Please use the editor that is inside the folder you want to change.')], ['Continue']);
    }
  }

  $('btn-open').addEventListener('click', function () {
    if (!window.showDirectoryPicker) { $('folder-input').click(); return; }
    window.showDirectoryPicker({ id: 'lab-website', mode: 'readwrite' }).then(function (h) {
      folder = h;
      return loadAll().then(function (ok) { opened(ok, h.name); });
    }).catch(function (e) {
      if (e && e.name === 'AbortError') return;
      console.error(e); folder = null;
      $('start-note').replaceChildren(el('div', { className: 'note bad', textContent: 'The folder could not be opened. Please try again and choose Allow when the browser asks.' }));
    });
  });
  $('folder-input').addEventListener('change', function (e) {
    var top = '';
    Array.prototype.forEach.call(e.target.files, function (x) { var p = x.webkitRelativePath.split('/'); top = p.shift(); downloads[p.join('/')] = x; });
    loadAll().then(function (ok) { opened(ok, top); });
  });
  if (!window.showDirectoryPicker) $('start-note').replaceChildren(el('div', { className: 'note warn', textContent: 'This browser cannot save into the folder. It will download the changed files instead, and you then move them into the "data" folder yourself. Chrome or Edge on a computer is easier.' }));

  /* ---- Save ---- */
  function allLists() {
    var out = [];
    SECTIONS.forEach(function (s) {
      var tabs = s.students ? [{ file: 'team.json', path: ['students'], main: 'name' }] : s.tabs || [];
      tabs.forEach(function (t) { if (data[t.file]) out.push({ s: s, t: t }); });
    });
    return out;
  }

  function save() {
    var files = dirtyFiles(), incomplete = [];
    if (!files.length) return Promise.resolve();
    allLists().forEach(function (x) {
      if (x.t.object || files.indexOf(x.t.file) < 0) return;
      var list = reach(x.t);
      for (var k = list.length - 1; k >= 0; k--) {
        if (x.t.strings ? !str(list[k]) : isBlank(Object.assign({}, list[k], { status: '', year: '', degree: '' }))) { list.splice(k, 1); open = null; }
        else if (!x.t.strings && !str(list[k][x.t.main])) incomplete.push(x.s.title + (x.t.label ? ', ' + x.t.label : ''));
      }
    });
    files.forEach(function (x) { snap[x] = JSON.stringify(data[x]); });
    files = dirtyFiles();
    if (!files.length) { draw(); return Promise.resolve(); }
    var ready = !incomplete.length ? Promise.resolve(1) : ask('Some entries have no name or title', [para('They will be saved, but the website will not show them. Look for the "Check" label in:'), el('ul', {}, incomplete.map(function (t) { return el('li', { textContent: t }); }))], ['Save anyway', 'Go back']).then(function (a) { return a === 0; });

    return ready.then(function (go) {
      if (!go) { draw(); return; }
      if (!folder) {
        files.forEach(function (x) { download(x, JSON.stringify(data[x], null, 2) + '\n'); saved[x] = snap[x]; problems[x] = null; });
        var photos = Object.keys(toDownload);
        photos.forEach(function (p) { download(p.split('/').pop(), toDownload[p]); });
        draw();
        return ask('Files downloaded', [para('Move them from your Downloads folder into the website folder, replacing the old ones:'), bullets(files.map(function (x) { return 'data/' + x; }).concat(photos)), para('Then upload the same files to the web server.')], ['OK']);
      }
      // Has something else changed the files since they were opened?
      return Promise.all(files.map(function (x) { return readText('data/' + x).then(function (t) { return t !== onDisk[x] ? x : ''; }, function () { return ''; }); })).then(function (l) {
        l = l.filter(Boolean);
        return !l.length ? 1 : ask('These files were changed outside the editor', [bullets(l), para('Saving replaces those changes with what you see here. The other version is kept under "Older versions".')], ['Cancel', 'Save mine']);
      }).then(function (ok) {
        if (ok !== 1) return;
        var time = stamp();
        return files.reduce(function (p, x) { return p.then(function () { return saveOne(x, time); }); }, Promise.resolve()).then(function () {
          var all = remember(files.map(function (x) { return 'data/' + x; }));
          draw();
          return ask('Saved on this computer', [para('To put the changes online, upload these files to the same places on the web server:'), bullets(all), el('p', {}, el('a', { href: 'HOW-TO-UPDATE.html#upload', target: '_blank', textContent: 'How to upload' }))], ['I have uploaded them', 'OK']).then(function (a) {
            if (a === 0) try { localStorage.removeItem('labUpload'); } catch (e) { /* not available */ }
          });
        });
      });
    }).catch(function (e) {
      console.error(e); draw();
      return ask('Could not save', [para('Your changes are still here. Close any other program that uses the website folder, check that it is not read-only, and press Save again.')], ['OK']);
    });
  }

  function saveOne(x, time) {
    var text = JSON.stringify(data[x], null, 2) + '\n', path = 'data/' + x;
    return readBuffer(path).then(function (old) { return write('_backups/' + x.replace('.json', '') + ' ' + time + '.json', new Blob([old])); }, function () { /* nothing to back up */ })
      .then(function () { return write(path, text); }).then(function () { return readText(path); }).then(function (back) {
        if (back !== text) throw new Error(path + ' was not written correctly');
        onDisk[x] = text; saved[x] = snap[x] = JSON.stringify(data[x]); problems[x] = null;
      });
  }

  /* ---- Older versions ---- */
  function drawBackups(main) {
    if (!folder) { main.append(el('p', { className: 'empty', textContent: 'Older versions are only kept when you use Chrome or Edge.' })); return; }
    main.append(el('p', { className: 'hint', textContent: 'Each time you save, the previous file is kept here. Bringing one back does not change anything until you press Save.' }));
    var found = [];
    folder.getDirectoryHandle('_backups').then(async function (h) {
      for await (var e of h.values()) { var m = /^(\w+) (\d{4}-\d{2}-\d{2}) (\d{2})-(\d{2})-(\d{2})\.json$/.exec(e.name); if (m && FILES.indexOf(m[1] + '.json') >= 0) found.push({ name: e.name, file: m[1] + '.json', when: m[2] + ', ' + m[3] + ':' + m[4] + ':' + m[5], sort: m[2] + m[3] + m[4] + m[5] }); }
    }).catch(function () { /* no backups yet */ }).then(function () {
      if (!current.backups) return;
      if (!found.length) { main.append(el('p', { className: 'empty', textContent: 'Nothing here yet.' })); return; }
      found.sort(function (a, b) { return a.sort < b.sort ? 1 : -1; });
      found.slice(0, 200).forEach(function (b) {
        main.append(el('div', { className: 'item' }, el('div', { className: 'row' }, el('div', { className: 'name' }, el('b', { textContent: b.file }), el('small', { textContent: 'Replaced on ' + b.when })),
          button('Bring back', 'small', function () {
            readText('_backups/' + b.name).then(function (t) {
              data[b.file] = prepare(b.file, t); problems[b.file] = null; changed(b.file); drawNav(); drawNotes(); showState();
              return ask('Older version loaded', [para(b.file + ' now has the content it had before ' + b.when + '. Check it, then press Save to keep it.')], ['OK']);
            }).catch(function () { ask('This version could not be read', [para('Please try another one.')], ['OK']); });
          }))));
      });
    });
  }

  /* ---- Preview: the page asks this window for the unsaved data ---- */
  $('btn-preview').addEventListener('click', function () {
    var page = current.page || 'index.html', tab = current.tabs && current.tabs[tabIndex];
    if (tab && tab.page) page = tab.page;
    previewWindow = window.open(page + '?preview=1', 'labPreview');
    if (!previewWindow) ask('Preview was blocked', [para('Please allow pop-ups for this page and press Preview again.')], ['OK']);
    else previewWindow.focus();
  });
  window.addEventListener('message', function (e) {
    if (!previewWindow || e.source !== previewWindow || !e.data || e.data.labPreview !== 'get' || !data[e.data.file]) return;
    e.source.postMessage({ labPreview: 'data', file: e.data.file, text: JSON.stringify(data[e.data.file]) }, location.protocol === 'file:' ? '*' : location.origin);
  });

  $('btn-undo').addEventListener('click', undo);
  $('btn-save').addEventListener('click', function () { $('btn-save').disabled = true; save().then(showState, showState); });
  window.addEventListener('beforeunload', function (e) { if (dirtyFiles().length) { e.preventDefault(); e.returnValue = ''; } });
})();
