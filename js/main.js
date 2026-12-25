/* ============================================================
   LiDAR@IITK — IIT Kanpur
   main.js — shared code for every page

   You do NOT need to edit this file to update the website.
   All content lives in the "data" folder (see HOW-TO-UPDATE.html).

   What is in here:
     1. Reading data files, including ones with typing mistakes
     2. Cleaning up values (years, links, photos, dates ...)
     3. Drawing lists safely: one bad entry never hides the others
     4. Icons
     5. The header, menu and footer shared by all pages

   For developers: after changing a .js or .css file, raise the number in
   "?v=7" in all .html files. Otherwise returning visitors keep the old one.
   ============================================================ */

(function () {
  'use strict';

  var GeoLab = window.GeoLab = window.GeoLab || {};
  var isFile = location.protocol === 'file:';

  /* ============================================================
     1. READING DATA FILES
     ============================================================ */

  /* Bytes -> text. Copes with files saved by older Notepad versions. */
  GeoLab.decode = function (buffer) {
    var b = new Uint8Array(buffer);
    if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b);
    if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); }
    catch (e) { return new TextDecoder('windows-1252').decode(b); }
  };

  /* Normal JSON first. If that fails, read it the forgiving way. */
  GeoLab.parse = function (text) {
    try { return JSON.parse(text.replace(/^\uFEFF/, '')); }
    catch (e) { return GeoLab.parseLoose(text); }
  };

  /* Forgiving reader: accepts missing or extra commas, curly quotes,
     line breaks inside text, unclosed quotes and missing brackets. */
  GeoLab.parseLoose = function (src) {
    var i = 0, n = src.length;
    var QUOTE = /["\u201C\u201D\u201E]/;
    // What may follow a quote mark that really ends a piece of text
    var AFTER = /^(?:\s*$|[ \t]*,[ \t]*\r?\n|\s*[}\]]|[ \t]*\r?\n|\s*,\s*(?:$|["\u201C\u201D{}\[\],]|-?\d|\/\/|true\b|false\b|null\b)|\s*["\u201C\u201D][\w ]{1,40}["\u201C\u201D]\s*:)/;
    // A new line that starts like this means the previous quote was never closed
    var NEXT = /^\s*(?:["\u201C\u201D][\w ]{1,40}["\u201C\u201D]\s*:|[{}\]])/;

    var openLists = 0;
    // Of all the ] still to come, how many close a list that is open now?
    function closersAhead() {
      var depth = 0, found = 0;
      src.slice(i).replace(/"(?:[^"\\\n]|\\.)*"/g, '').replace(/[\[\]]/g, function (b) {
        if (b === '[') depth++; else if (depth) depth--; else found++;
        return b;
      });
      return found;
    }

    function ws() {
      for (;;) {
        while (i < n && /[\s\uFEFF]/.test(src[i])) i++;
        if (src.substr(i, 2) === '//') { while (i < n && src[i] !== '\n') i++; }
        else if (src.substr(i, 2) === '/*') { var e = src.indexOf('*/', i); i = e < 0 ? n : e + 2; }
        else return;
      }
    }

    function text(colonEnds, inList) {
      var out = '', c, rest;
      i++;
      while (i < n) {
        c = src[i];
        if (c === '\\') {
          var x = src[i + 1], map = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', '"': '"', '\\': '\\', '/': '/' };
          if (x === 'u' && /^[0-9a-fA-F]{4}$/.test(src.substr(i + 2, 4))) { out += String.fromCharCode(parseInt(src.substr(i + 2, 4), 16)); i += 6; }
          else if (map[x] !== undefined) { out += map[x]; i += 2; }
          else { out += '\\'; i++; }
        } else if (c === '\n' || c === '\r') {
          rest = src.slice(i, i + 400);
          if (NEXT.test(rest) || (inList && /^\s*["\u201C\u201D][^"\u201C\u201D\n]*["\u201C\u201D]\s*(?:,|\]|\n)/.test(rest))) return out.replace(/[\s,]+$/, '');
          while (i < n && /\s/.test(src[i])) i++;
          out = out.replace(/\s+$/, '') + ' ';
        } else if (QUOTE.test(c)) {
          rest = src.slice(i + 1, i + 200);
          if (AFTER.test(rest) || (colonEnds && /^\s*:/.test(rest)) ||
              (colonEnds && !inList && /^[A-Za-z_][\w ]{0,39}$/.test(out) && /^\s*(?:["\u201C\u201D\[{]|-?\d)/.test(rest))) { i++; return out; }
          out += c; i++;
        } else { out += c; i++; }
      }
      return out.replace(/[\s}\],]+$/, '');
    }

    /* A number, true/false, or text whose opening quote was forgotten */
    function bare() {
      var line = /^[^\r\n]*/.exec(src.slice(i, i + 5000))[0];
      var m = /^(?:-?\d+(?:\.\d+)?|true|false|null)(?=\s*(?:[,}\]]|\/\/|$))/.exec(line);
      if (m) {
        i += m[0].length;
        return m[0] === 'null' ? null : m[0] === 'true' ? true : m[0] === 'false' ? false : Number(m[0]);
      }
      m = /^(.*?)(?:["\u201C\u201D]\s*(?=,|[}\]]|$)|(?=,\s*["\u201C\u201D][\w ]{1,40}["\u201C\u201D]\s*:)|(?=[\s,}\]]*$))/.exec(line);
      i += m[0].length;
      return m[1].replace(/^[\s:="\u201C\u201D]+/, '').trim();
    }

    function value(key) {
      ws();
      if (src[i] === '{') { i++; return fields({}); }
      if (src[i] === '[') { i++; return list(key); }
      if (i < n && QUOTE.test(src[i])) return text(false);
      return bare();
    }

    function fields(out) {
      for (;;) {
        ws();
        if (i >= n) return out;
        var c = src[i];
        if (c === ',') { i++; continue; }
        if (c === '}') { i++; return out; }
        if (c === ']' && closersAhead() > openLists) { i++; continue; }   // one ] too many
        if (c === '{' || c === ']') return out;                          // a closing } was forgotten
        var key, m = /^["\u201C\u201D]([A-Za-z_][\w ]{0,39}?)\s*:/.exec(src.slice(i, i + 60));
        if (m) { key = m[1]; i += m[0].length - 1; }                     // "name: "..."
        else if (QUOTE.test(c)) key = text(true);
        else {
          m = /^[A-Za-z_][\w-]*/.exec(src.slice(i, i + 60));
          if (!m) { i++; continue; }
          key = m[0]; i += key.length;
          if (QUOTE.test(src[i] || '') && /^\s*:/.test(src.slice(i + 1, i + 10))) i++;   // name": "..."
        }
        ws();
        if (src[i] === ':') i++;
        else if (!/^[A-Za-z_][\w ]{0,39}$/.test(key) || !/["\u201C\u201D\[{\d-]/.test(src[i] || '')) continue;   // not a field at all
        ws();
        if (src[i] === ',' || src[i] === '}') { out[key] = ''; continue; }
        out[key] = value(key);
        // The opening [ of a list was forgotten: collect the other entries as well
        var v = out[key], next = src.slice(i, i + 400);
        if (v && typeof v === 'object' && !Array.isArray(v) ? /^\s*(?:,\s*\{|\])/.test(next) && closersAhead() > openLists
          : typeof v === 'string' && /^\s*,\s*["\u201C\u201D][^"\u201C\u201D\n]*["\u201C\u201D]\s*[,\]]/.test(next)) {
          out[key] = [v].concat(list(key));
        }
      }
    }

    function list(name) {
      openLists++;
      var out = entries(name);
      openLists--;
      return out;
    }

    function entries(name) {
      var out = [];
      for (;;) {
        ws();
        if (i >= n) return out;
        var c = src[i], start = i;
        if (c === ',') { i++; continue; }
        if (c === ']') { i++; return out; }
        if (c === '}') {
          if (closersAhead() < openLists || /^[\s}\]]*$/.test(src.slice(i))) return out;   // ] was forgotten
          i++; continue;                                               // one } too many
        }
        if (QUOTE.test(c)) {
          var s = text(true, true);
          ws();
          if (src[i] === ':') {
            // A "field": here means either ] or an opening { was forgotten
            i = start;
            var after = src.slice(start).replace(/^.[^:]*:\s*/, '');
            if (/^[\[{]/.test(after)) return out;
            out.push(fields({}));
          } else out.push(s);
          continue;
        }
        var v = value(name);
        if (v !== null) out.push(v);
        if (i === start) i++;
      }
    }

    var first = src.search(/[{\[]/);
    if (first < 0) throw new Error('No data found in this file');
    i = first;
    var data;
    if (/["\u201C\u201D]\s*:\s*$/.test(src.slice(0, first))) { i = 0; data = fields({}); }   // the very first { was forgotten
    else data = value('');
    // If a stray } ended the file early, pick up whatever follows it
    var guard = 0, m;
    openLists = 0;
    while (!Array.isArray(data) && guard++ < 50 && (m = /["\u201C\u201D]\w+["\u201C\u201D]\s*:/.exec(src.slice(i)))) {
      i += m.index;
      var more = fields({});
      Object.keys(more).forEach(function (k) { if (!(k in data)) data[k] = more[k]; });
    }
    return data;
  };

  /* "Title", " title " and "DOI" all become "title", "title" and "doi". */
  GeoLab.tidyKeys = function (v) {
    if (Array.isArray(v)) return v.map(GeoLab.tidyKeys);
    if (!v || typeof v !== 'object') return v;
    var out = {};
    Object.keys(v).forEach(function (k) {
      if (k === '__proto__') return;
      out[k.trim().toLowerCase().replace(/[\s-]+/g, '_')] = GeoLab.tidyKeys(v[k]);
    });
    return out;
  };

  /* ---- Preview: editor.html hands its unsaved data to this page ---- */
  var preview = false;
  try {
    if (window.opener && window.opener !== window) {
      if (/[?&]preview\b/.test(location.search)) sessionStorage.setItem('labPreview', '1');
      preview = isFile || sessionStorage.getItem('labPreview') === '1';
    }
  } catch (e) { preview = isFile && !!window.opener; }

  function askEditor(file) {
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () { done(); reject(new Error('Editor did not answer')); }, 1500);
      function done() { clearTimeout(timer); window.removeEventListener('message', hear); }
      function hear(e) {
        // Only the window that opened this page, and only from the same site
        if (e.source !== window.opener || (!isFile && e.origin !== location.origin)) return;
        if (!e.data || e.data.labPreview !== 'data' || e.data.file !== file) return;
        done(); resolve(String(e.data.text));
      }
      window.addEventListener('message', hear);
      window.opener.postMessage({ labPreview: 'get', file: file }, isFile ? '*' : location.origin);
    });
  }

  function fetchText(path) {
    // "no-cache" = always ask the server whether the file has changed
    return fetch(path, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(path + ' (' + r.status + ')');
      return r.arrayBuffer();
    }).then(GeoLab.decode);
  }

  var loaded = {};
  GeoLab.load = function (file) {
    if (!loaded[file]) {
      var path = 'data/' + file;
      var get = function () {
        return fetchText(path).catch(function () {
          return new Promise(function (r) { setTimeout(r, 800); }).then(function () { return fetchText(path); });
        });
      };
      loaded[file] = (preview ? askEditor(file).catch(get) : get()).then(function (t) {
        var d = GeoLab.parse(t);
        if (!d || typeof d !== 'object') throw new Error(path + ' is empty');
        return GeoLab.tidyKeys(d);
      });
    }
    return loaded[file];
  };

  /* ============================================================
     2. CLEANING UP VALUES
     ============================================================ */

  GeoLab.str = function (v) {
    return (v === null || v === undefined || typeof v === 'object') ? '' : String(v).trim();
  };

  GeoLab.escapeHTML = function (v) {
    return GeoLab.str(v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  /* Adds a missing https:// and refuses anything that is not a web link. */
  GeoLab.url = function (v) {
    var s = GeoLab.str(v).replace(/\s+/g, '');
    if (!s || s === '#') return '';
    if (/^https?:\/\/[^\/]/i.test(s)) return s;
    if (/^\/\//.test(s)) return 'https:' + s;
    if (/^(?:[\w-]+\/)*[\w%().-]+\.(?:pdf|docx?|pptx?|xlsx?|zip|jpe?g|png|html?)$/i.test(s)) return s;   // a file on this website
    if (/^[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}(?::\d+)?(?:[\/?#].*)?$/i.test(s)) return 'https://' + s;
    return '';
  };

  /* The address in the code that Google Maps gives under Share, "Embed a map" */
  GeoLab.mapCode = function (v) {
    var m = /https:\/\/www\.google\.com\/maps\/embed\?[^\s"<>]+/.exec(GeoLab.str(v));
    return m ? m[0].replace(/&amp;/g, '&').replace(/&#39;/g, "'") : '';
  };

  GeoLab.doi = function (v) {
    var s = GeoLab.str(v).replace(/^(?:https?:\/\/)?(?:dx\.)?doi\.org\//i, '').replace(/^doi\s*:\s*/i, '');
    if (/^10\.\d{3,}\/\S+$/.test(s)) return 'https://doi.org/' + encodeURI(s).replace(/#/g, '%23').replace(/\?/g, '%3F');
    return GeoLab.url(v);
  };

  GeoLab.email = function (v) {
    var s = GeoLab.str(v).replace(/^mailto:/i, '');
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : '';
  };

  /* Accepts "x.jpg", "data\photos\x.jpg" or a full C:\... path. */
  GeoLab.photo = function (v) {
    var s = (typeof v === 'string' ? v : '').trim()
      .replace(/[\b]/g, '/b').replace(/\n/g, '/n').replace(/\t/g, '/t').replace(/\r/g, '/r').replace(/\f/g, '/f')
      .replace(/\\/g, '/').trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s)) return s;
    var at = s.toLowerCase().lastIndexOf('data/photos/');
    if (at >= 0) s = s.slice(at);
    else if (/^[a-z]:|^file:/i.test(s) || s.indexOf('/') < 0) s = 'data/photos/' + s.split('/').pop();
    return encodeURI(decodeURI_(s.replace(/^[.\/]+/, '')));
  };
  function decodeURI_(s) { try { return decodeURI(s); } catch (e) { return s; } }

  GeoLab.year = function (v) {
    var m = GeoLab.str(v).match(/(?:19|20)\d{2}/);
    return m ? Number(m[0]) : 0;
  };

  /* Last year of "2024–2027", "2024-27", "2024 – present" */
  GeoLab.endYear = function (v) {
    var s = GeoLab.str(v), short = /((?:19|20)\d{2})\s*[-–—\/]\s*(\d{2})(?!\d)/.exec(s);
    if (/present|ongoing|current|till|now/i.test(s)) return 9999;
    if (short) return Number(short[1].slice(0, 2) + short[2]);
    var all = s.match(/(?:19|20)\d{2}/g);
    return all ? Number(all[all.length - 1]) : 0;
  };

  GeoLab.projectStatus = function (p) {
    var s = GeoLab.str(p.status).toLowerCase();
    if (/complet|finish|clos|past|ended|inactive|done/.test(s)) return 'completed';
    if (/on.?going|active|current|progress|running/.test(s)) return 'ongoing';
    return GeoLab.endYear(p.period) >= new Date().getFullYear() ? 'ongoing' : 'completed';
  };

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  /* Understands 2026, 2026-06, 2026-06-15, 15/06/2026, 06/2026, "June 2026" ... */
  GeoLab.date = function (v) {
    var s = GeoLab.str(v), y = 0, m = 0, d = 0, x;
    if ((x = /^(\d{4})(?:[-\/.](\d{1,2}))?(?:[-\/.](\d{1,2}))?/.exec(s))) { y = +x[1]; m = +(x[2] || 0); d = +(x[3] || 0); }
    else if ((x = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/.exec(s))) { d = +x[1]; m = +x[2]; y = +x[3]; }
    else if ((x = /^(\d{1,2})[-\/.](\d{4})$/.exec(s))) { m = +x[1]; y = +x[2]; }
    else {
      y = GeoLab.year(s);
      MONTHS.forEach(function (name, k) { if (new RegExp('\\b' + name.slice(0, 3), 'i').test(s)) m = m || k + 1; });
      x = /\b(\d{1,2})(?:st|nd|rd|th)?\b/.exec(s.replace(/\d{4}/, ''));
      if (m && x) d = +x[1];
    }
    if (m > 12) m = d = 0;
    if (d > 31) d = 0;
    var p = function (k) { return (k < 10 ? '0' : '') + k; };
    return {
      key: y ? y + '-' + p(m) + '-' + p(d) : '',
      last: y ? y + '-' + p(m || 12) + '-' + p(d || 31) : '',
      label: y ? (d ? d + ' ' : '') + (m ? MONTHS[m - 1] + ' ' : '') + y : s
    };
  };

  GeoLab.isPast = function (ev) {
    var end = GeoLab.date(ev.end_date).last || GeoLab.date(ev.date).last, t = new Date();
    var p = function (k) { return (k < 10 ? '0' : '') + k; };
    return !!end && end < t.getFullYear() + '-' + p(t.getMonth() + 1) + '-' + p(t.getDate());
  };

  /* "Dr. Vivek Anand" and "Vivek Anand" are the same person */
  var TITLES = /^(?:(?:dr|prof|mr|ms|mrs|maj|lt|col)(?:\.\s*|\s+))+/i;
  GeoLab.bareName = function (name) { return GeoLab.str(name).replace(TITLES, '').replace(/\s+/g, ' ').toLowerCase(); };

  GeoLab.initials = function (name) {
    var parts = GeoLab.str(name).replace(TITLES, '').split(/\s+/).filter(Boolean);
    if (!parts.length) return '';
    return (parts[0].charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : '')).toUpperCase();
  };

  /* Always gives back a list, whatever was typed. */
  GeoLab.list = function (v) {
    if (v === null || v === undefined || v === '') return [];
    return (Array.isArray(v) ? v : [v]).filter(function (x) {
      return x !== null && x !== undefined && (typeof x === 'object' || GeoLab.str(x) !== '');
    });
  };

  /* A list of entries. Entries without the main field (e.g. a name) are skipped. */
  GeoLab.items = function (v, mainField) {
    return GeoLab.list(v).map(function (x) {
      if (typeof x !== 'object') { var o = {}; o[mainField] = x; return o; }
      return x;
    }).filter(function (x) { return !Array.isArray(x) && GeoLab.str(x[mainField]) !== ''; });
  };

  /* Largest number first; equal ones keep the order they have in the file. */
  GeoLab.newestFirst = function (items, number) {
    return items.map(function (x, k) { return { x: x, k: k, n: number(x) }; })
      .sort(function (a, b) { return (b.n > a.n ? 1 : b.n < a.n ? -1 : a.k - b.k); })
      .map(function (o) { return o.x; });
  };

  /* ---- Students ----
     team.json has ONE list of students. "degree" and "status" decide where a
     person appears: changing "status" from "current" to "alumni" moves them. */
  var DEGREES = ['PhD', 'M.Tech', 'B.Tech'];

  GeoLab.degree = function (v) {
    var s = GeoLab.str(v), k = s.toLowerCase().replace(/[^a-z]/g, '');
    if (/^(phd|doctor|dphil)/.test(k)) return DEGREES[0];
    if (/^(mtech|masteroftech)/.test(k)) return DEGREES[1];
    if (/^(btech|bacheloroftech)/.test(k)) return DEGREES[2];
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Other';
  };

  var LEFT = /alum|\bgraduated|former|passed|complet|\bleft\b|\bpast\b|finish|awarded|\bended\b|\bover\b/;
  GeoLab.isAlumni = function (s) {
    var v = GeoLab.str(s.status).toLowerCase(), y = GeoLab.year(s.year);
    if (LEFT.test(v)) return true;
    if (/current|on.?going|pursu|\bactive|enrol|present|continu/.test(v)) return false;
    return y > 0 && y <= new Date().getFullYear();   // no status given: a graduation year means alumni
  };

  /* A fellow or postdoc whose time at the lab is over */
  GeoLab.hasLeft = function (r) { return LEFT.test(GeoLab.str(r.status).toLowerCase()); };

  /* One flat list. Also understands the older layout with separate lists
     ("phd_current", "phd_alumni", ...). */
  GeoLab.flatStudents = function (s) {
    if (!s || typeof s !== 'object' || Array.isArray(s) || typeof s.name === 'string') {
      return GeoLab.list(s).map(function (p) { return typeof p === 'object' ? p : { name: p }; });
    }
    var out = [];
    Object.keys(s).forEach(function (key) {
      var words = key.split('_').filter(function (w) { return w && !/^(current|alum|former|past|student)/.test(w); });
      var status = /alum|former|past/.test(key) ? 'alumni' : 'current';
      GeoLab.list(s[key]).forEach(function (p) {
        if (typeof p !== 'object') p = { name: p };
        out.push(Object.assign({ name: p.name, degree: GeoLab.degree(words.join(' ')), status: status }, p));
      });
    });
    return out;
  };

  /* Everybody to show, without people who were entered twice by accident. */
  GeoLab.students = function (team) {
    var all = GeoLab.items(GeoLab.flatStudents(team.students), 'name');
    function same(a, b) {
      return GeoLab.bareName(a.name) === GeoLab.bareName(b.name) && GeoLab.degree(a.degree) === GeoLab.degree(b.degree) &&
        ['topic', 'email', 'photo', 'linkedin'].some(function (k) { var v = GeoLab.str(a[k]).toLowerCase(); return v && v === GeoLab.str(b[k]).toLowerCase(); });
    }
    return all.filter(function (a, i) {
      return !all.some(function (b, j) {
        if (i === j || !same(a, b)) return false;
        // Copied to the alumni but still among the current students: the alumni entry counts
        if (GeoLab.isAlumni(a) !== GeoLab.isAlumni(b)) return GeoLab.isAlumni(b);
        return j < i && GeoLab.year(a.year) === GeoLab.year(b.year);
      });
    });
  };

  /* PhD (Current), M.Tech (Current) ... PhD Alumni ... A new degree gets its own group. */
  GeoLab.studentGroups = function (list) {
    var degrees = DEGREES.slice(), out = [];
    list.forEach(function (s) {
      var d = GeoLab.degree(s.degree);
      if (!degrees.some(function (x) { return x.toLowerCase() === d.toLowerCase(); })) degrees.push(d);
    });
    [false, true].forEach(function (alumni) {
      degrees.forEach(function (d) {
        var g = { degree: d, alumni: alumni, label: d + (alumni ? ' Alumni' : ' (Current)') };
        g.has = function (s) { return GeoLab.isAlumni(s) === alumni && GeoLab.degree(s.degree).toLowerCase() === d.toLowerCase(); };
        g.members = list.filter(g.has);
        if (DEGREES.indexOf(d) >= 0 || g.members.length) out.push(g);
      });
    });
    return out;
  };

  /* ============================================================
     3. DRAWING SAFELY
     ============================================================ */

  GeoLab.emptyState = function (message) {
    return '<div class="empty-state">' + GeoLab.escapeHTML(message) + '</div>';
  };

  /* Entries -> HTML. If one entry fails, only that entry is left out. */
  GeoLab.html = function (items, toHtml, where) {
    return items.map(function (x, k) {
      try { return toHtml(x, k); } catch (e) { console.warn('Skipped an entry in ' + where, x, e); return ''; }
    }).join('');
  };

  /* Draw a list into the element with this id. */
  GeoLab.draw = function (id, items, toHtml, emptyMessage) {
    var el = document.getElementById(id);
    if (el) el.innerHTML = GeoLab.html(items, toHtml, id) || (emptyMessage ? GeoLab.emptyState(emptyMessage) : '');
  };

  /* Load a file and run each section on its own, so one cannot break another. */
  GeoLab.sections = function (file, ids, steps) {
    return GeoLab.load(file).then(function (data) {
      steps.forEach(function (step) {
        try { step(data); } catch (e) { console.error('Problem showing part of ' + file, e); }
      });
    }, function (e) {
      console.error('Could not load data/' + file, e);
      ids.forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.innerHTML = GeoLab.emptyState(isFile
          ? 'This content appears on the live website, or when you press Preview in editor.html.'
          : 'This section is being updated. Please check back shortly.');
      });
    });
  };

  /* A photo that is missing or misspelt is replaced by the "other" picture,
     or by the fallback text, for example the person's initials. */
  GeoLab.img = function (photo, alt, fallback, other) {
    var src = GeoLab.photo(photo) || other;
    if (!src) return GeoLab.escapeHTML(fallback);
    return '<img src="' + GeoLab.escapeHTML(src) + '" alt="' + GeoLab.escapeHTML(alt) + '" data-fallback="' + GeoLab.escapeHTML(fallback) + '"' +
      (other && other !== src ? ' data-other="' + GeoLab.escapeHTML(other) + '"' : '') + '>';
  };
  document.addEventListener('error', function (e) {
    var t = e.target, other = t && t.tagName === 'IMG' && t.getAttribute('data-other');
    if (other) { t.removeAttribute('data-other'); t.src = other; }
    else if (t && t.tagName === 'IMG' && t.hasAttribute('data-fallback')) t.replaceWith(t.getAttribute('data-fallback'));
  }, true);

  GeoLab.link = function (url, html, attrs) {
    var u = GeoLab.url(url);
    return u ? '<a href="' + GeoLab.escapeHTML(u) + '" target="_blank" rel="noopener noreferrer"' + (attrs ? ' ' + attrs : '') + '>' + html + '</a>' : '';
  };

  /* ============================================================
     4. ICONS (Lucide). Use the name in the "icon" field of lab.json.
     ============================================================ */
  GeoLab.icons = {
    'radar': '<circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/><path d="M7.76 7.76a6 6 0 0 0 0 8.49"/><path d="M4.93 4.93a10 10 0 0 0 0 14.14"/>',
    'cpu': '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="2" x2="9" y2="4"/><line x1="15" y1="2" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="22"/><line x1="15" y1="20" x2="15" y2="22"/><line x1="2" y1="9" x2="4" y2="9"/><line x1="2" y1="15" x2="4" y2="15"/><line x1="20" y1="9" x2="22" y2="9"/><line x1="20" y1="15" x2="22" y2="15"/>',
    'tree-pine': '<path d="m17 14 3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14"/><path d="m14 10 3 3.3a1 1 0 0 1-.7 1.7H7.7a1 1 0 0 1-.7-1.7L10 10"/><path d="M12 2l4 8H8Z"/><line x1="12" y1="22" x2="12" y2="20"/>',
    'building-2': '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>',
    'brain': '<path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96-.46 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 4.44-1.14"/><path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96-.46 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-4.44-1.14"/>',
    'file-check': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="m9 15 2 2 4-4"/>',
    'satellite': '<path d="M13 7 9 3 5 7l4 4"/><path d="m17 11 4 4-4 4-4-4"/><path d="m8 12 4 4 6-6-4-4Z"/><path d="m16 8 3-3"/><path d="M9 21a6 6 0 0 0-6-6"/>',
    'layers': '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
    'truck': '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
    'server': '<rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/>',
    'handshake': '<path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/>',
    'landmark': '<line x1="3" y1="22" x2="21" y2="22"/><line x1="6" y1="18" x2="6" y2="11"/><line x1="10" y1="18" x2="10" y2="11"/><line x1="14" y1="18" x2="14" y2="11"/><line x1="18" y1="18" x2="18" y2="11"/><polygon points="12 2 20 7 4 7"/>',
    'calendar': '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    'car': '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>',
    'leaf': '<path d="M11 20a10 10 0 0 0 10-10 25.9 25.9 0 0 0-1.04-7.281 1 1 0 0 0-1.755-.325C15.833 5.5 13 5.5 9.8 6.1A7 7 0 0 0 11 20"/><path d="M2 21a5 5 0 0 1 2.911-4.544C7.613 15.212 8.351 15.24 11 13"/>',
    'city': '<path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M12 6h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M16 6h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/><path d="M8 6h.01"/><path d="M9 22v-3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3"/><rect x="4" y="2" width="16" height="20" rx="2"/>',
    'drone': '<path d="M10 10 7 7"/><path d="m10 14-3 3"/><path d="m14 10 3-3"/><path d="m14 14 3 3"/><path d="M14.205 4.139a4 4 0 1 1 5.439 5.863"/><path d="M19.637 14a4 4 0 1 1-5.432 5.868"/><path d="M4.367 10a4 4 0 1 1 5.438-5.862"/><path d="M9.795 19.862a4 4 0 1 1-5.429-5.873"/><rect x="10" y="8" width="4" height="8" rx="1"/>',
    'industry': '<path d="M12 16h.01"/><path d="M16 16h.01"/><path d="M3 19a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5a.5.5 0 0 0-.769-.422l-4.462 2.844A.5.5 0 0 1 15 10.5v-2a.5.5 0 0 0-.769-.422L9.77 10.922A.5.5 0 0 1 9 10.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2z"/><path d="M8 16h.01"/>',
    'plane': '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2"/>',
    'map': '<path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15"/><path d="M9 3.236v15"/>',
    'globe': '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
    'camera': '<path d="M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z"/><circle cx="12" cy="13" r="3"/>',
    'trophy': '<path d="M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2"/><path d="M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2"/><path d="M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3"/><path d="M4 22h16"/><path d="M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z"/><path d="M6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3"/>',
    'award': '<path d="m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526"/><circle cx="12" cy="8" r="6"/>',
    'book': '<path d="M12 5v16"/><path d="M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z"/>',
    'users': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><path d="M16 3.128a4 4 0 0 1 0 7.744"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/>',
    'database': '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>',
    'water': '<path d="M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05"/><path d="M12.56 6.6A11 11 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97"/>',
    'file-text': '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>'
  };
  /* Research areas show the scan picture that belongs to their icon (css/img/area-....webp).
     Any other icon is drawn as points. */
  var SCANS = {
    'car': 'car', 'truck': 'car', 'brain': 'brain', 'cpu': 'brain', 'leaf': 'leaf', 'tree-pine': 'forest', 'city': 'city', 'building-2': 'city',
    'drone': 'drone', 'plane': 'drone', 'industry': 'industry', 'water': 'water', 'map': 'map', 'globe': 'map'
  };
  GeoLab.scan = function (icon) {
    var k = GeoLab.str(icon).toLowerCase();
    return Object.prototype.hasOwnProperty.call(SCANS, k) ? 'css/img/area-' + SCANS[k] + '.webp' : '';
  };
  /* Small solid symbols. Font Awesome Free 6.0.0 by @fontawesome, fontawesome.com, licence CC BY 4.0 */
  var GLYPHS = {
    email: ['0 0 512 512', 'M256 352c-16.53 0-33.06-5.422-47.16-16.41L0 173.2V400C0 426.5 21.49 448 48 448h416c26.51 0 48-21.49 48-48V173.2l-208.8 162.5C289.1 346.6 272.5 352 256 352zM16.29 145.3l212.2 165.1c16.19 12.6 38.87 12.6 55.06 0l212.2-165.1C505.1 137.3 512 125 512 112C512 85.49 490.5 64 464 64h-416C21.49 64 0 85.49 0 112C0 125 6.01 137.3 16.29 145.3z'],
    linkedin: ['0 0 448 512', 'M416 32H31.9C14.3 32 0 46.5 0 64.3v383.4C0 465.5 14.3 480 31.9 480H416c17.6 0 32-14.5 32-32.3V64.3c0-17.8-14.4-32.3-32-32.3zM135.4 416H69V202.2h66.5V416zm-33.2-243c-21.3 0-38.5-17.3-38.5-38.5S80.9 96 102.2 96c21.2 0 38.5 17.3 38.5 38.5 0 21.3-17.2 38.5-38.5 38.5zm282.1 243h-66.4V312c0-24.8-.5-56.7-34.5-56.7-34.6 0-39.9 27-39.9 54.9V416h-66.4V202.2h63.7v29.2h.9c8.9-16.8 30.6-34.5 62.9-34.5 67.2 0 79.7 44.3 79.7 101.9V416z'],
    website: ['0 0 512 512', 'M352 256C352 278.2 350.8 299.6 348.7 320H163.3C161.2 299.6 159.1 278.2 159.1 256C159.1 233.8 161.2 212.4 163.3 192H348.7C350.8 212.4 352 233.8 352 256zM503.9 192C509.2 212.5 512 233.9 512 256C512 278.1 509.2 299.5 503.9 320H380.8C382.9 299.4 384 277.1 384 256C384 234 382.9 212.6 380.8 192H503.9zM493.4 160H376.7C366.7 96.14 346.9 42.62 321.4 8.442C399.8 29.09 463.4 85.94 493.4 160zM344.3 160H167.7C173.8 123.6 183.2 91.38 194.7 65.35C205.2 41.74 216.9 24.61 228.2 13.81C239.4 3.178 248.7 0 256 0C263.3 0 272.6 3.178 283.8 13.81C295.1 24.61 306.8 41.74 317.3 65.35C328.8 91.38 338.2 123.6 344.3 160H344.3zM18.61 160C48.59 85.94 112.2 29.09 190.6 8.442C165.1 42.62 145.3 96.14 135.3 160H18.61zM131.2 192C129.1 212.6 127.1 234 127.1 256C127.1 277.1 129.1 299.4 131.2 320H8.065C2.8 299.5 0 278.1 0 256C0 233.9 2.8 212.5 8.065 192H131.2zM194.7 446.6C183.2 420.6 173.8 388.4 167.7 352H344.3C338.2 388.4 328.8 420.6 317.3 446.6C306.8 470.3 295.1 487.4 283.8 498.2C272.6 508.8 263.3 512 255.1 512C248.7 512 239.4 508.8 228.2 498.2C216.9 487.4 205.2 470.3 194.7 446.6H194.7zM190.6 503.6C112.2 482.9 48.59 426.1 18.61 352H135.3C145.3 415.9 165.1 469.4 190.6 503.6V503.6zM321.4 503.6C346.9 469.4 366.7 415.9 376.7 352H493.4C463.4 426.1 399.8 482.9 321.4 503.6V503.6z'],
    external: ['0 0 512 512', 'M384 320c-17.67 0-32 14.33-32 32v96H64V160h96c17.67 0 32-14.32 32-32s-14.33-32-32-32L64 96c-35.35 0-64 28.65-64 64V448c0 35.34 28.65 64 64 64h288c35.35 0 64-28.66 64-64v-96C416 334.3 401.7 320 384 320zM502.6 9.367C496.8 3.578 488.8 0 480 0h-160c-17.67 0-31.1 14.32-31.1 31.1c0 17.67 14.32 31.1 31.99 31.1h82.75L178.7 290.7c-12.5 12.5-12.5 32.76 0 45.26C191.2 348.5 211.5 348.5 224 336l224-226.8V192c0 17.67 14.33 31.1 31.1 31.1S512 209.7 512 192V31.1C512 23.16 508.4 15.16 502.6 9.367z']
  };
  GeoLab.glyph = function (name) {
    return '<svg class="glyph" viewBox="' + GLYPHS[name][0] + '" fill="currentColor" aria-hidden="true"><path d="' + GLYPHS[name][1] + '"/></svg>';
  };

  GeoLab.svgIcon = function (key) {
    var k = GeoLab.str(key).toLowerCase();
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (Object.prototype.hasOwnProperty.call(GeoLab.icons, k) ? GeoLab.icons[k] : GeoLab.icons.radar) + '</svg>';
  };

  /* ============================================================
     5. HEADER, MENU AND FOOTER (one copy for all pages)
     ============================================================ */

  var MENU = [
    ['index.html', 'Home'], ['research.html', 'Research'], ['projects.html', 'Projects'],
    ['publications.html', 'Publications'], ['team.html', 'Team'], ['facilities.html', 'Facilities'],
    ['collaborations.html', 'Collaborations'], ['news.html', 'News'], ['contact.html', 'Contact']
  ];

  function menuLinks(pages, ctaClass) {
    var here = decodeURI_(location.pathname.split('/').pop()) || 'index.html';
    return MENU.filter(function (m) { return !pages || pages.indexOf(m[1]) >= 0; }).map(function (m) {
      var cls = [];
      if (ctaClass && m[1] === 'Contact') cls.push(ctaClass);
      if (!pages && m[0] === here) cls.push('active');
      return '<a href="' + m[0] + '"' + (cls.length ? ' class="' + cls.join(' ') + '"' : '') + (!pages && m[0] === here ? ' aria-current="page"' : '') + '>' + m[1] + '</a>';
    }).join('');
  }

  /* The rings of a laser scanner */
  var MARK = '<svg viewBox="0 0 40 40" fill="none" stroke-linecap="round" aria-hidden="true"><circle cx="20" cy="20" r="3.6" fill="#5FD3E8"/>' +
    '<circle cx="20" cy="20" r="9.5" stroke="#fff" stroke-width="2.4" stroke-dasharray="0 4.2636"/><circle cx="20" cy="20" r="17" stroke="#B7D4E5" stroke-width="2" stroke-dasharray="0 4.8552"/></svg>';
  var BRAND = '<a class="brand" href="index.html">' + MARK + '<span><span class="b1" data-text="site.name">LiDAR@IITK</span> <span class="b2" data-text="site.institute">IIT Kanpur</span></span></a>';
  var CONTACTS = '<a data-contact="email"></a><a data-contact="phone"></a>';

  GeoLab.header = function () {
    document.getElementById('site-header').outerHTML =
      '<a class="skip" href="#main">Skip to content</a>' +
      '<div class="topbar"><div class="container">' +
        '<span class="topbar-tag" data-text="site.top_bar">LiDAR@IITK · DEPT. OF CIVIL ENGINEERING · IIT KANPUR</span>' +
        '<div class="topbar-links">' + CONTACTS + '</div>' +
      '</div></div>' +
      '<header class="site-nav"><div class="container nav-row">' + BRAND +
        '<nav class="nav-links" aria-label="Main">' + menuLinks(null, 'nav-cta') + '</nav>' +
        '<button class="nav-toggle" type="button" aria-expanded="false" aria-controls="mobile-menu">Menu<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg></button>' +
      '</div><nav class="mobile-menu" id="mobile-menu" aria-label="Main">' + menuLinks() + '<div class="menu-contact">' + CONTACTS + '</div></nav></header>';
    var toggle = document.querySelector('.nav-toggle');
    toggle.addEventListener('click', function () {
      toggle.setAttribute('aria-expanded', String(document.querySelector('.mobile-menu').classList.toggle('open')));
    });
  };

  GeoLab.footer = function () {
    document.getElementById('site-footer').outerHTML =
      '<footer class="site-footer"><div class="container"><div class="footer-grid">' +
        '<div class="footer-col">' + BRAND +
        '<p data-text="site.footer_about">Advancing research and innovation in LiDAR, autonomous systems, simulation, geospatial technologies, and spatial intelligence. Department of Civil Engineering, IIT Kanpur.</p></div>' +
        '<div class="footer-col"><h2>Explore</h2>' + menuLinks(['Research', 'Projects', 'Publications', 'Team']) + '</div>' +
        '<div class="footer-col"><h2>Lab</h2>' + menuLinks(['Facilities', 'Collaborations', 'News', 'Contact']) + '</div>' +
        '<div class="footer-col"><h2>Institution</h2><div id="footer-links"></div>' + CONTACTS + '</div>' +
      '</div><div class="footer-bottom"><span data-text="site.copyright">© LiDAR@IITK, IIT Kanpur. All rights reserved.</span>' +
        '<span class="footer-credit">Designed and developed by <a href="https://voodooed.github.io/" target="_blank" rel="noopener noreferrer" class="developer-link">Vivek Anand</a></span>' +
      '</div></div></footer>';
    if (preview || isFile) {
      var note = document.createElement('div');
      note.setAttribute('role', 'status');
      note.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:999;max-width:340px;background:#fff7d6;color:#4a3b00;border:1px solid #e0c65a;border-radius:8px;padding:10px 14px;font:500 13px/1.5 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.2)';
      note.textContent = preview ? 'Preview. Visitors do not see this until you save and upload.'
        : 'You opened this page directly from a folder, so its content cannot load. To see it, open editor.html and press Preview.';
      document.body.appendChild(note);
    }
    fillSite();
  };

  /* ---- Texts from data/site.json, for every element with data-text="..." ---- */
  var WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
  var counts = {};

  function fillCount(el) {
    var tpl = el._template, k = el.getAttribute('data-text'), c = counts[k];
    if (!tpl || tpl.indexOf('{count}') < 0) return;
    var word = c === undefined ? '' : WORDS[c] || String(c);
    var s = tpl.replace(/\{count\}\s*/g, function (all, at) { return word ? (at === 0 ? word : word.toLowerCase()) + ' ' : ''; });
    el.textContent = s.charAt(0).toUpperCase() + s.slice(1);
  }

  /* {count} in a text becomes "Six", "Seven" ... as entries are added. */
  GeoLab.count = function (key, n) {
    counts[key] = n;
    document.querySelectorAll('[data-text="' + key + '"]').forEach(fillCount);
  };

  function showTexts() { document.documentElement.classList.remove('wait-text'); }

  /* The texts of the last visit, shown at once while the current ones load */
  var KEY = 'labSite:' + location.pathname.replace(/[^\/]*$/, '');
  function lastTexts() {
    if (preview || isFile) return null;
    try { var s = JSON.parse(localStorage.getItem(KEY)); return s && typeof s === 'object' ? s : null; } catch (e) { return null; }
  }

  /* Large headings: a word such as "In-House" is not cut at its hyphen */
  function fillHeading(el, text) {
    el.textContent = '';
    text.split(/([^\s-]+(?:-[^\s-]+)+)/).forEach(function (part, k) {
      if (k % 2 === 0 || part.length > 22) { el.append(part); return; }
      var word = document.createElement('span');
      word.className = 'nowrap'; word.textContent = part; el.append(word);
    });
  }

  function at(site, path) { return path.split('.').reduce(function (o, k) { return o && typeof o === 'object' ? o[k] : undefined; }, site); }

  function applyTexts(site) {
    document.querySelectorAll('[data-text]').forEach(function (el) {
      var v = at(site, el.getAttribute('data-text'));
      if (v === undefined || v === null || typeof v === 'object') return;   // keep the text in the page
      el._template = GeoLab.str(v);
      if (/^H[12]$/.test(el.tagName)) fillHeading(el, el._template); else el.textContent = el._template;
      el.style.display = el._template ? '' : 'none';
      fillCount(el);
    });
    // The picture at the top of a page: the lab's own, or the simulated scan if there is none
    document.querySelectorAll('[data-picture]').forEach(function (el) {
      var own = GeoLab.photo(at(site, el.getAttribute('data-picture')));
      el._scan = el._scan || el.getAttribute('src');
      if (own) el.setAttribute('data-other', el._scan); else el.removeAttribute('data-other');
      if (el.getAttribute('src') !== (own || el._scan)) el.src = own || el._scan;
    });
    var c = site.contact && typeof site.contact === 'object' ? site.contact : {};
    document.querySelectorAll('[data-contact]').forEach(function (el) {
      var kind = el.getAttribute('data-contact'), v = GeoLab.str(c[kind]), a = el.closest('a');
      el.textContent = v;
      if (a && kind === 'email' && GeoLab.email(v)) a.href = 'mailto:' + GeoLab.email(v);
      if (a && kind === 'phone' && v) a.href = 'tel:' + v.replace(/[^+\d]/g, '');
    });
    GeoLab.draw('footer-links', GeoLab.items(site.footer_links, 'name'), function (l) {
      return GeoLab.link(l.link, GeoLab.escapeHTML(l.name));
    });
  }

  function fillSite() {
    var old = lastTexts();
    if (old) { applyTexts(old); showTexts(); }
    GeoLab.load('site.json').then(function (site) {
      applyTexts(site);
      if (!preview) try { localStorage.setItem(KEY, JSON.stringify(site)); } catch (e) { /* not available */ }
    }).catch(function (e) { console.error('Could not load data/site.json', e); }).then(showTexts);
  }

  // Hide editable texts for a moment so an old version never flashes up first
  document.documentElement.classList.add('wait-text');
  setTimeout(showTexts, 2500);
})();
