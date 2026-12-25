/* ============================================================
   LiDAR@IITK — IIT Kanpur
   pages.js — turns the data files into the content of each page

   You do NOT need to edit this file to update the website.
   Each page has <body data-page="..."> and the matching function
   below fills it from the "data" folder.
   ============================================================ */

(function () {
  'use strict';

  var G = window.GeoLab, h = G.escapeHTML, str = G.str;
  var pages = {};
  var VERSION = (/\?.*$/.exec(document.currentScript.src) || [''])[0];   // "?v=7"

  function byId(id) { return document.getElementById(id); }
  function joined(parts, sep) { return parts.map(str).filter(Boolean).map(h).join(sep); }
  function para(cls, text) { return str(text) ? '<p' + (cls ? ' class="' + cls + '"' : '') + '>' + h(text) + '</p>' : ''; }
  var DOT = '&nbsp;· ';   // stays at the end of a line, never at the start of the next

  /* ------------------ Layouts used on several pages ------------------ */

  /* A row of buttons where one is active at a time */
  function buttonRow(id, buttons, cls, onPick) {
    var el = byId(id);
    el.innerHTML = buttons.map(function (b, k) {
      return '<button type="button" class="' + cls + (k === 0 ? ' active' : '') + '" aria-pressed="' + (k === 0) + '">' + h(b.label) +
        (b.count === undefined ? '' : '<span class="count">' + b.count + '</span>') + '</button>';
    }).join('');
    Array.prototype.forEach.call(el.children, function (btn, k) {
      btn.addEventListener('click', function () {
        Array.prototype.forEach.call(el.children, function (b) { b.classList.toggle('active', b === btn); b.setAttribute('aria-pressed', String(b === btn)); });
        onPick(buttons[k].value);
      });
    });
  }

  /* A name on the left, what it is about on the right */
  function entry(cls, name, detail, text) {
    return '<article class="entry ' + cls + '"><div><h3>' + name + '</h3>' + detail + '</div><div>' + text + '</div></article>';
  }

  /* A label on the left (a year, "Ongoing"), the entries that belong to it on the right */
  function group(label, rows, cls) {
    return rows ? '<section class="ledger-group' + (cls || '') + '"><h3 class="ledger-label">' + h(label) + '</h3><div class="ledger-rows">' + rows + '</div></section>' : '';
  }

  /* Entries that are already sorted, collected under their year */
  function underYears(id, items, yearOf, toHtml, empty, clsOf) {
    var groups = [];
    items.forEach(function (x) {
      var y = str(yearOf(x)) || 'No year', g = groups[groups.length - 1];
      if (!g || g.label !== y) groups.push(g = { label: y, items: [] });
      g.items.push(x);
    });
    G.draw(id, groups, function (g) {
      var cls = clsOf ? clsOf(g.items) : '';
      return group(g.label, G.html(g.items, function (x) { return toHtml(x, cls); }, id), cls);
    }, empty);
  }

  /* A research area: its own picture, or the scan that suits its icon, or the icon drawn as points */
  function area(a) {
    var scan = G.scan(a.icon), pic = G.photo(a.image) || scan ? G.img(a.image, '', '', scan).replace('<img', '<img loading="lazy"') : G.svgIcon(a.icon);
    return '<article class="area"><div class="area-pic">' + pic + '</div><h3>' + h(a.title) + '</h3>' + para('', a.description) + '</article>';
  }

  /* Ongoing first, then the most recent */
  function sortProjects(list) {
    return G.newestFirst(G.items(list, 'title'), function (p) {
      return (G.projectStatus(p) === 'ongoing' ? 1e5 : 0) + G.endYear(p.period);
    });
  }

  function projectRow(p, tag) {
    var st = G.projectStatus(p), by = h(p.sponsor) + (st === 'ongoing' ? ' <span class="badge">Ongoing</span>' : '');
    return '<article class="project-card ' + st + '"><div class="project-main"><' + tag + ' class="project-title">' + h(p.title) + '</' + tag + '>' +
      (by ? '<p class="project-by">' + by + '</p>' : '') + '</div>' + para('project-when', p.period) + para('project-sum', p.amount) + '</article>';
  }

  /* ---------------------------- Home ---------------------------- */

  /* The scan at the top can be coloured in three ways */
  var KEYS = {
    'height': 'Low <i class="ramp ramp-height"></i> High',
    'intensity': 'Weak return <i class="ramp ramp-intensity"></i> Strong return',
    'class': [['#A98762', 'Ground'], ['#5DBB7A', 'Vegetation'], ['#EC7A4B', 'Building'], ['#8C9BA8', 'Road'], ['#FFD45E', 'Power line']]
      .map(function (c) { return '<span><i style="background:' + c[0] + '"></i>' + c[1] + '</span>'; }).join('')
  };

  function heroScan() {
    var section = document.querySelector('.hero'), box = byId('hero-pic'), bar = byId('scan-bar'), note = byId('scan-note'), fly = byId('scan-fly');
    var first = box.querySelector('img'), wanted = 'class', live = null, label = note.textContent, tools = byId('scan-tools');
    function reveal() { box.classList.remove('hold'); box.classList.add('sweep'); }
    function showScan() {
      if (first.complete) box.classList.remove('hold');
      else ['load', 'error'].forEach(function (ev) { first.addEventListener(ev, reveal); });
      liveScan();
    }
    if (!first.complete) box.classList.add('hold');
    byId('scan-key').innerHTML = KEYS[wanted];

    G.load('site.json').catch(function () { return {}; }).then(function (site) {
      /* A picture of the lab's own replaces the simulated scan (editor: Home page, Main picture) */
      var home = site.home || {}, src = G.photo(home.picture), text = str(home.picture_caption), own = new Image();
      if (!src) return showScan();
      own.onerror = showScan;
      own.onload = function () {
        own.alt = text;
        box.replaceChildren(own);
        bar.querySelectorAll('.scan-views, .scan-key').forEach(function (x) { x.hidden = true; });
        note.textContent = text;
        bar.hidden = !text;
        reveal();
      };
      own.src = src;
    });

    bar.addEventListener('click', function (e) {
      var b = e.target.closest('[data-view]'), view = b && b.getAttribute('data-view');
      if (!b || view === wanted) return;
      wanted = view;
      bar.querySelectorAll('[data-view]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      byId('scan-key').innerHTML = KEYS[view];
      if (live) live.colour(view); else swapPicture(view);
    });

    /* The new colours sweep over the old ones as soon as the picture has arrived */
    function swapPicture(view) {
      var next = box.querySelector('picture').cloneNode(false);
      next.className = '';
      next.style.visibility = 'hidden';
      next.innerHTML = box.querySelector('picture').innerHTML.replace(/hero-[a-z]+(-small)?\.webp/g, 'hero-' + view + '$1.webp');
      next.querySelector('img').addEventListener('load', function () {
        if (wanted !== view) { next.remove(); return; }
        next.style.visibility = '';
        next.classList.add('sweep');
        next.addEventListener('animationend', function () {   // only the pictures underneath, a newer one may already be on top
          while (next.previousElementSibling && next.previousElementSibling.matches('picture')) next.previousElementSibling.remove();
        });
      });
      [].slice.call(box.querySelectorAll('picture')).pop().after(next);
    }

    /* Once the page is there, the picture turns into a scan that visitors can move, fly over and scan themselves */
    function liveScan() {
      var touch = window.matchMedia('(hover: none)').matches, progress = byId('scan-progress'), views = bar.querySelector('.scan-views'), key = byId('scan-key');
      var hint = label + (touch ? '. Swipe to turn it, tap to send the drone.' : '. Drag to turn it, point at something to send the drone there.');
      function flying(on) {
        views.hidden = key.hidden = tools.hidden = on; progress.hidden = !on; fly.textContent = on ? 'Stop' : 'Scan it yourself';
        note.textContent = on ? (touch ? 'Lead the drone with your finger until every corner is scanned. If you let go, it flies by itself.' : 'Lead the drone with the pointer or the arrow keys until every corner is scanned. If you let go, it flies by itself.') : hint;
      }
      function clock(s) { return Math.floor(s / 60) + ':' + ('0' + Math.floor(s % 60)).slice(-2); }
      function many(points) { return (points / 1e6).toFixed(2) + ' million points'; }
      moving('valley', section, {
        ready: function () { note.textContent = hint; fly.hidden = tools.hidden = false; live.colour(wanted); },
        progress: function (part, points, time) {
          progress.querySelector('i').style.width = Math.round(part * 100) + '%';
          progress.querySelector('b').textContent = Math.round(part * 100) + ' %';
          progress.lastElementChild.textContent = many(points) + ', ' + clock(time);
        },
        stopped: function () { flying(false); },
        done: function (points, time, best) {               // best: the best time so far, 0 if this was the first survey
          flying(false); fly.textContent = 'Scan it again';
          note.textContent = 'Survey complete: ' + many(points) + ' in ' + clock(time) + '. ' + (!best ? 'Can you do it faster?' : time < best ? 'A new best time!' : 'Your best time is ' + clock(best) + '.');
        },
        lost: function () { live = null; flying(false); fly.hidden = tools.hidden = true; note.textContent = label; }
      }).then(function (l) {
        live = l;
        tools.addEventListener('click', function (e) { var b = e.target.closest('[data-turn]'); if (b) l.turn(Number(b.getAttribute('data-turn'))); });
        pausing(byId('scan-pause'), l, 'the drone');
        fly.addEventListener('click', function () {
          if (progress.hidden) { flying(true); live.start(); } else { flying(false); live.stop(); }
        });
      }).catch(function (e) { console.info('The scan stays a picture: ' + e.message); });
    }
  }

  /* Loads scan.js when it is needed, and not at all for visitors who save data */
  var scanCode = null;
  function moving(name, el, ui) {
    if ((navigator.connection || {}).saveData) return Promise.reject(new Error('data saver is on'));
    scanCode = scanCode || new Promise(function (ok, no) {
      function go() { var s = document.createElement('script'); s.src = 'js/scan.js' + VERSION; s.onload = ok; s.onerror = function () { no(new Error('js/scan.js is missing')); }; document.head.append(s); }
      if (document.readyState === 'complete') go(); else window.addEventListener('load', go);
    });
    return scanCode.then(function () { return G[name](el, ui); });
  }

  function pausing(button, live, what) {
    button.addEventListener('click', function () {
      var on = button.classList.toggle('paused');
      button.setAttribute('aria-label', (on ? 'Start ' : 'Pause ') + what);
      live.pause(on);
    });
  }

  /* The street behind the lab's mandate is a picture at first; the live scan starts when the section comes near */
  function streetScan() {
    var section = byId('drive'), button = byId('drive-pause');
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var watch = new IntersectionObserver(function (seen) {
      if (!seen[seen.length - 1].isIntersecting) return;
      watch.disconnect();
      moving('street', section, {
        ready: function () { button.hidden = false; },
        lost: function () { button.hidden = true; }
      }).then(function (live) { pausing(button, live, 'the moving scan'); }).catch(function (e) { console.info('The street stays a picture: ' + e.message); });
    }, { rootMargin: '600px' });
    watch.observe(section);
  }

  pages.home = function () {
    heroScan();
    streetScan();

    G.sections('site.json', ['why-grid'], [
      function (site) {
        var list = G.items((site.home || {}).highlights, 'title'), labels = list.some(function (w) { return str(w.label); });
        byId('why-grid').classList.toggle('no-labels', !labels);
        G.draw('why-grid', list, function (w) {
          return '<article class="why-card">' + (labels ? '<p class="why-label">' + h(w.label) + '</p>' : '') + '<h3>' + h(w.title) + '</h3><p>' + h(w.text) + '</p></article>';
        });
      },
      /* The professor's photo stands beside the quote if the quote is theirs */
      function (site) {
        G.load('team.json').then(function (team) {
          var prof = team.professor || {}, by = str((site.home || {}).quote_by).toLowerCase(), name = G.bareName(prof.name);
          if (name && by.indexOf(name) >= 0 && str(site.home.quote)) byId('quote-photo').innerHTML = G.photo(prof.photo) ? G.img(prof.photo, prof.name, '') : '';
        }, function () { /* the quote works without a photo */ });
      }
    ]);

    G.sections('lab.json', ['focus-grid'], [
      function (lab) { byId('lab-desc').textContent = str(lab.description); },
      function (lab) {
        var stats = G.items(lab.stats, 'value'), el = byId('stats-strip');
        el.style.setProperty('--stats', Math.min(stats.length, 6) || 1);
        el.style.setProperty('--stats-tablet', stats.length > 4 ? 3 : stats.length || 1);
        G.draw('stats-strip', stats, function (s) {
          return '<div class="stat-cell"><span class="stat-num">' + h(s.value) + '</span><span class="stat-label">' + h(s.label) + '</span></div>';
        });
        el.hidden = !stats.length;
      },
      function (lab) {
        var areas = G.items(lab.focus_areas, 'title');
        G.count('home.research_text', areas.length);
        G.draw('focus-grid', areas, area, 'No research areas listed yet.');
      }
    ]);

    G.sections('projects.json', ['feat-projects'], [function (data) {
      G.draw('feat-projects', sortProjects(data.projects).slice(0, 6), function (p) { return projectRow(p, 'h3'); }, 'No projects listed yet.');
    }]);

    G.sections('collaborations.json', ['partners'], [function (data) {
      var groups = [['Government', data.government], ['Industry', data.industry], ['Academic', data.academic]]
        .map(function (g) { return { label: g[0], items: G.items(g[1], 'name') }; }).filter(function (g) { return g.items.length; });
      byId('partners').style.setProperty('--cols', groups.length || 1);
      G.draw('partners', groups, function (g) {
        return '<div><h3>' + g.label + '</h3><ul>' + G.html(g.items, function (c) { return '<li>' + h(c.name) + '</li>'; }, 'partners') + '</ul></div>';
      });
    }]);
  };

  /* -------------------------- Research -------------------------- */
  pages.research = function () {
    G.sections('lab.json', ['focus-grid', 'groups-grid', 'research-topics'], [
      function (lab) {
        var areas = G.items(lab.focus_areas, 'title');
        G.count('research_page.domains_text', areas.length);
        G.draw('focus-grid', areas, area, 'No research areas listed yet.');
      },
      function (lab) {
        var groups = G.items(lab.research_groups, 'name');
        G.count('research_page.groups_text', groups.length);
        G.draw('groups-grid', groups, function (g) { return entry('group-card', h(g.name), '', para('', g.description)); }, 'No research groups listed yet.');
      },
      function (lab) {
        G.draw('research-topics', G.list(lab.research_areas), function (a) { return '<p class="topic">' + h(a) + '</p>'; }, 'No topics listed yet.');
      }
    ]);
  };

  /* -------------------------- Projects -------------------------- */
  pages.projects = function () {
    G.sections('projects.json', ['projects-grid', 'impact-grid', 'companies-grid'], [
      function (data) {
        var all = sortProjects(data.projects);
        var groups = [{ label: 'Ongoing', value: 'ongoing' }, { label: 'Completed', value: 'completed' }];
        groups.forEach(function (g) { g.items = all.filter(function (p) { return G.projectStatus(p) === g.value; }); g.count = g.items.length; });
        function show(status) {
          G.draw('projects-grid', groups.filter(function (g) { return status === 'all' || g.value === status; }), function (g) {
            return group(g.label, G.html(g.items, function (p) { return projectRow(p, 'h4'); }, 'projects-grid'));
          }, 'No projects match this filter yet.');
        }
        buttonRow('project-filter', [{ label: 'All', value: 'all', count: all.length }].concat(groups), 'filter-btn', show);
        show('all');
      },
      function (data) {
        G.draw('impact-grid', G.list(data.impact_projects), function (t) { return '<p class="impact-item">' + h(t) + '</p>'; }, 'No entries listed yet.');
      },
      function (data) {
        G.draw('companies-grid', G.items(data.companies, 'name'), function (c) {
          var meta = joined([str(c.type) ? str(c.type) + ' at IIT Kanpur' : '', c.founded], ', ');
          return '<article class="company-card"><h3 class="company-name">' + h(c.name) + '</h3>' + (meta ? '<p class="detail">' + meta + '</p>' : '') +
            para('', c.description) + para('company-state', c.status) + '</article>';
        }, 'No companies listed yet.');
      }
    ]);
  };

  /* ------------------------ Publications ------------------------ */
  pages.publications = function () {
    var FIRST = 10;

    function byYear(list) { return G.newestFirst(G.items(list, 'title'), function (p) { return G.year(p.year); }); }
    function yearOf(p) { return G.year(p.year) || str(p.year); }
    function count(kind, n) { byId('count-' + kind).textContent = n; }

    /* One layout for papers and books. "source" is the field with the journal, venue or publisher. */
    function papers(id, list, source, empty) {
      underYears(id, list, yearOf, function (p) {
        var url = G.doi(p.doi) || G.url(p.link);
        var label = G.doi(p.doi).indexOf('https://doi.org/') === 0 ? 'DOI' : 'Link';
        var last = [h(p[source]), url ? G.link(url, label, 'aria-label="' + label + ': ' + h(p.title) + '"') : ''].filter(Boolean).join(DOT);
        return '<article class="row-item"><p class="row-title">' + h(p.title) + '</p>' + para('row-meta', p.authors) + (last ? '<p class="row-source">' + last + '</p>' : '') + '</article>';
      }, empty);
    }

    G.sections('publications.json', ['journal-list', 'conference-list', 'patents-list', 'books-list'], [
      /* Google Scholar: the figures and a link to the full profile */
      function (data) {
        var s = typeof data.scholar === 'string' ? { link: data.scholar } : data.scholar || {}, box = byId('scholar');
        var link = G.link(s.link, 'View full profile', 'class="btn btn-outline-dark"'), when = G.date(s.updated).label;
        var figures = [['Citations', s.citations], ['h-index', s.h_index], ['i10-index', s.i10_index]].filter(function (x) { return str(x[1]); });
        box.innerHTML = '<div class="scholar-name">Google Scholar' + (figures.length && when ? '<span>As of ' + h(when) + '</span>' : '') + '</div>' +
          figures.map(function (x) {
            var v = str(x[1]);
            return '<div class="scholar-figure"><b>' + h(/^\d+$/.test(v) ? Number(v).toLocaleString('en-IN') : v) + '</b><span>' + x[0] + '</span></div>';
          }).join('') + link;
        box.hidden = !figures.length && !link;
      },
      function (data) {
        var all = byYear(data.journal), open = false, btn = byId('journal-more-btn'), years = [];
        all.forEach(function (p) { var y = G.year(p.year); if (y && years.indexOf(y) < 0) years.push(y); });
        byId('journal-filter').innerHTML = '<label class="year-pick">Year <select id="journal-year"><option value="">All years</option>' +
          years.map(function (y) { return '<option>' + y + '</option>'; }).join('') + '</select></label>';
        var pick = byId('journal-year');
        function show() {
          var y = Number(pick.value), list = y ? all.filter(function (p) { return G.year(p.year) === y; }) : all;
          papers('journal-list', open || y ? list : list.slice(0, FIRST), 'journal', 'No journal papers listed yet.');
          btn.hidden = !!y || list.length <= FIRST;
          btn.textContent = open ? 'Show fewer' : 'Show all ' + list.length + ' journal papers';
        }
        btn.addEventListener('click', function () { open = !open; show(); if (!open) btn.scrollIntoView({ block: 'center' }); });
        pick.addEventListener('change', show);
        window.addEventListener('beforeprint', function () { if (!btn.hidden && !open) btn.click(); });   // on paper the list is complete
        count('journal', all.length);
        show();
      },
      function (data) { var list = byYear(data.conference); count('conference', list.length); papers('conference-list', list, 'venue', 'No conference papers listed yet.'); },
      function (data) {
        var list = byYear(data.patents);
        count('patents', list.length);
        underYears('patents-list', list, yearOf, function (p) {
          return '<article class="row-item"><p class="row-title">' + h(p.title) + '</p>' + para('row-meta', p.number) + '</article>';
        }, 'No patents listed yet.');
      },
      function (data) { var list = byYear(data.books); count('books', list.length); papers('books-list', list, 'publisher', 'No books listed yet.'); }
    ]);

    document.querySelectorAll('#pub-tabs .tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        document.querySelectorAll('#pub-tabs .tab').forEach(function (t) { t.classList.toggle('active', t === tab); t.setAttribute('aria-selected', String(t === tab)); });
        document.querySelectorAll('.tab-panel').forEach(function (p) { p.classList.toggle('active', p.id === 'panel-' + tab.dataset.tab); });
      });
    });
  };

  /* ---------------------------- Team ---------------------------- */
  pages.team = function () {
    function links(p) {
      var email = G.email(p.email);
      var all = (email ? '<a href="mailto:' + h(email) + '" title="Email" aria-label="Email ' + h(p.name) + '">' + G.glyph('email') + '</a>' : '') +
        G.link(p.linkedin, G.glyph('linkedin'), 'title="LinkedIn" aria-label="LinkedIn profile of ' + h(p.name) + '"') +
        G.link(p.website, G.glyph('website'), 'title="Website" aria-label="Website of ' + h(p.name) + '"');
      return all ? '<div class="student-links">' + all + '</div>' : '';
    }
    function photo(p) { return '<div class="student-avatar">' + G.img(p.photo, p.name, G.initials(p.name)) + '</div>'; }

    /* A large card with photo: fellows, postdocs and the current PhD students */
    function person(p, below) {
      return '<article class="student-card person">' + photo(p) + '<div><h3 class="student-name">' + h(p.name) + '</h3>' + para('student-topic', p.topic) + below + links(p) + '</div></article>';
    }
    function coGuide(s) { return para('student-meta', str(s.co_guide) ? 'Co-guide: ' + str(s.co_guide) : ''); }

    /* "Now: ..." for people who have left. If their fellowship at the lab is still written there, it is no longer "now". */
    var past = [];
    function now(p) {
      var text = str(p.affiliation), over = past.some(function (r) {
        return G.bareName(r.name) === G.bareName(p.name) && str(r.role) && text.toLowerCase().indexOf(str(r.role).toLowerCase()) === 0;
      });
      return { text: !text || over ? text : 'Now: ' + text, over: over };
    }

    /* Photos are shown where at least one person of the group has one */
    function photosIn(list) { return list.some(function (s) { return G.photo(s.photo); }) ? ' with-photos' : ''; }
    function student(s, photos) {
      var tag = G.isAlumni(s) ? 'h4' : 'h3';
      return '<article class="student-card student-row">' + (photos ? photo(s) : '') + '<div class="student-who"><' + tag + ' class="student-name">' + h(s.name) + '</' + tag + '>' + links(s) + '</div>' +
        '<div class="student-info">' + para('student-topic', s.topic) + (G.isAlumni(s) ? para('student-now', now(s).text) : coGuide(s)) + '</div></article>';
    }

    G.sections('team.json', ['past-researcher-grid', 'student-grid'], [
      function (data) {
        var prof = data.professor || {};
        if (str(prof.name)) byId('prof-name').textContent = str(prof.name);
        byId('prof-designation').textContent = [str(prof.title), str(prof.institution)].filter(Boolean).join(', ');
        byId('prof-bio').textContent = str(prof.bio);
        byId('prof-avatar').innerHTML = G.img(prof.photo, prof.name, G.initials(prof.name));
        G.draw('prof-education', G.items(prof.education, 'degree'), function (e) {
          return '<div class="edu-entry"><span class="edu-year">' + h(e.year) + '</span><div><b>' + h(e.degree) + '</b><br>' + joined([e.school, e.note], ', ') + '</div></div>';
        });
        G.draw('prof-specs', G.list(prof.specializations), function (s) { return '<li>' + h(s) + '</li>'; });
        G.draw('prof-fellowships', G.list(prof.fellowships), function (s) { return '<li>' + h(s) + '</li>'; });
        ['prof-education', 'prof-specs', 'prof-fellowships'].forEach(function (id) { byId(id).previousElementSibling.hidden = !byId(id).innerHTML; });
      },
      function (data) {
        var students = G.students(data), all = G.items(data.researchers, 'name');
        past = all.filter(G.hasLeft);
        function fellows(id, list) {
          G.draw(id, list, function (r) {
            // An empty photo, link or current position is taken from the same person's student entry
            var same = students.filter(function (s) { return G.bareName(s.name) === G.bareName(r.name); }), p = Object.assign({}, r);
            ['photo', 'email', 'linkedin', 'website', 'affiliation'].forEach(function (k) {
              same.forEach(function (s) { if (!str(p[k])) p[k] = s[k]; });
            });
            var n = G.hasLeft(r) ? now(p) : {};
            return person(p, para('student-meta', p.role) + (n.over ? '' : para('student-now', n.text)));
          });
          byId(id).parentElement.hidden = !list.length;
        }
        fellows('researcher-grid', all.filter(function (r) { return !G.hasLeft(r); }));
        fellows('past-researcher-grid', past);
        byId('researchers').hidden = document.querySelector('.page-nav [href="#researchers"]').hidden = !all.length;
      },
      function (data) {
        var el = byId('student-grid'), groups = G.studentGroups(G.students(data)).filter(function (g) { return g.members.length; });
        function show(g) {
          if (g.alumni) {
            el.className = 'ledger';
            underYears('student-grid', G.newestFirst(g.members, function (s) { return G.year(s.year); }), function (s) { return G.year(s.year) || str(s.year); }, student, '', photosIn);
          } else if (G.degree(g.degree) === 'PhD') {
            el.className = 'researcher-grid';
            G.draw('student-grid', g.members, function (s) { return person(s, coGuide(s)); });
          } else {
            var photos = photosIn(g.members);
            el.className = 'rules' + photos;
            G.draw('student-grid', g.members, function (s) { return student(s, photos); });
          }
        }
        buttonRow('student-tabs', groups.map(function (g) { return { label: g.label, value: g, count: g.members.length }; }), 'tab', show);
        byId('student-tabs').hidden = !groups.length;
        if (groups.length) show(groups[0]); else el.innerHTML = G.emptyState('There are currently no members listed in this category.');
      }
    ]);
  };

  /* ------------------------- Facilities ------------------------- */
  pages.facilities = function () {
    function link(url, text) { return G.link(url, text, 'class="btn btn-outline-dark"'); }
    function photo(f) { return G.photo(f.image) ? '<div class="facility-photo">' + G.img(f.image, f.name, '') + '</div>' : ''; }
    function list(id, items, button) {
      G.draw(id, G.items(items, 'name'), function (f) {
        return entry('facility-card', h(f.name), para('detail', f.category) + photo(f),
          para('', f.description) + para('', f.specs) + para('detail', f.access) + link(f.link, button));
      }, 'No entries yet in this category.');
    }
    G.sections('facilities.json', ['sensors-grid', 'vehicles-grid', 'datasets-grid', 'computing-grid', 'platforms-grid'], [
      function (d) { list('sensors-grid', d.sensors, 'Visit website'); },
      function (d) { list('vehicles-grid', d.vehicles, 'Visit website'); },
      function (d) { list('datasets-grid', d.datasets, 'Open dataset website'); },
      function (d) { list('computing-grid', d.computing, 'Visit website'); },
      function (d) { list('platforms-grid', d.platforms, 'Visit website'); }
    ]);
  };

  /* ----------------------- Collaborations ----------------------- */
  pages.collaborations = function () {
    function list(id, items) {
      G.draw(id, G.items(items, 'name'), function (c) {
        var people = G.html(G.items(c.persons, 'name'), function (p) {
          return '<li class="collab-person">' + (G.link(p.link, h(p.name)) || h(p.name)) + '</li>';
        }, id);
        return entry('collab-card', G.link(c.link, h(c.name) + G.glyph('external')) || h(c.name),
          people ? '<ul class="collab-persons" aria-label="People">' + people + '</ul>' : '', para('', c.description));
      }, 'No entries yet in this category.');
    }
    G.sections('collaborations.json', ['government-grid', 'industry-grid', 'academic-grid'], [
      function (d) { list('government-grid', d.government); },
      function (d) { list('industry-grid', d.industry); },
      function (d) { list('academic-grid', d.academic); }
    ]);
  };

  /* ---------------------------- News ---------------------------- */
  pages.news = function () {
    function when(x) { return str(x.display_date) || G.date(x.date).label; }
    function year(n) { return G.date(n.date).key.slice(0, 4); }

    G.sections('news.json', ['news-list', 'events-grid', 'workshops-grid'], [
      function (data) {
        var all = G.items(data.news, 'text').sort(function (a, b) { return G.date(b.date).key.localeCompare(G.date(a.date).key); });
        var cats = [];
        function same(a, b) { return str(a).toLowerCase() === str(b).toLowerCase(); }
        function inCat(cat) { return all.filter(function (n) { return !cat || same(n.category, cat); }); }
        all.forEach(function (n) { if (str(n.category) && !cats.some(function (c) { return same(c, n.category); })) cats.push(str(n.category)); });
        function show(cat) {
          underYears('news-list', inCat(cat), year, function (n) {
            // The year alone is already on the left
            var details = joined([when(n) === year(n) ? '' : when(n), n.category], DOT), link = G.link(n.link, 'Read more', 'aria-label="Read more: ' + h(n.text) + '"');
            return '<article class="row-item news-row"><p class="row-title">' + h(n.text) + '</p><p class="row-meta">' + [details, link].filter(Boolean).join(DOT) + '</p></article>';
          }, 'No news in this category yet.');
        }
        buttonRow('news-filter', [{ label: 'All', value: '', count: all.length }].concat(cats.map(function (c) { return { label: c, value: c, count: inCat(c).length }; })), 'filter-btn', show);
        show('');
      },
      function (data) { upcoming('events-grid', data.events, 'No upcoming events at the moment.'); },
      function (data) { upcoming('workshops-grid', data.workshops, 'No workshops scheduled at the moment.'); }
    ]);

    /* Soonest first. Entries disappear by themselves once their date has passed. */
    function upcoming(id, list, empty) {
      var items = G.items(list, 'title').filter(function (e) { return !G.isPast(e); })
        .sort(function (a, b) { return (G.date(a.date).key || '9').localeCompare(G.date(b.date).key || '9'); });
      G.draw(id, items, function (e) {
        return '<article class="event-card">' + para('detail', when(e)) + '<h3>' + h(e.title) + '</h3>' + para('', e.description) + G.link(e.link, 'More details', 'aria-label="More details: ' + h(e.title) + '"') + '</article>';
      }, empty);
    }
  };

  /* --------------------------- Contact -------------------------- */
  pages.contact = function () {
    G.sections('site.json', [], [function (site) {
      var options = G.list((site.contact_page || {}).form_subjects);
      if (options.length) byId('cf-subject').innerHTML = options.map(function (o) { return '<option>' + h(o) + '</option>'; }).join('');
    }, function (site) { showMap(site.contact || {}); }]);

    /* The map comes from the code that Google Maps gives. A name also works, but Google may then show several places.
       What is missing in the data stays as it is in the page. */
    function showMap(c) {
      var v = str(c.map), src = G.mapCode(v), url = G.url(c.map_link), frame = document.querySelector('.map-wrap iframe'), link = byId('map-link');
      if (!src && v && !/:\/\/|</.test(v)) src = 'https://www.google.com/maps?q=' + encodeURIComponent(v) + '&output=embed';
      if (src && frame.getAttribute('src') !== src) frame.src = src;
      if (!v && c.map !== undefined) frame.parentNode.hidden = true;
      if (url) link.href = url; else if (c.map_link !== undefined) link.hidden = true;
    }

    byId('contact-form').addEventListener('submit', function (e) {
      e.preventDefault();
      function val(id) { return byId(id).value; }
      var to = document.querySelector('.contact-card [data-contact="email"]').textContent;
      var body = 'Name: ' + val('cf-name') + '\nEmail: ' + val('cf-email') + (val('cf-org') ? '\nOrganization: ' + val('cf-org') : '') + '\n\n' + val('cf-message');
      window.location.href = 'mailto:' + to + '?subject=' + encodeURIComponent('[Lab Website] ' + val('cf-subject')) + '&body=' + encodeURIComponent(body);
    });
  };

  var run = pages[document.body.getAttribute('data-page')];
  if (run) run();
})();
