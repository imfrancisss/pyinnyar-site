/* Tiny runtime that runs the Pyinnyar draft pages outside the Claude artifact viewer. */
(function () {
  var esc = function (v) { return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  function lookup(scope, path) {
    var parts = path.trim().split('.'); var v = scope;
    for (var i = 0; i < parts.length; i++) { if (v == null) return undefined; v = v[parts[i]]; }
    return v;
  }
  function parse(src) {
    var re = /<(\/?)sc-(if|for)\b([^>]*)>/g, root = { children: [] }, stack = [root], last = 0, m;
    function text(s) { if (s) stack[stack.length - 1].children.push({ t: 'text', s: s }); }
    while ((m = re.exec(src))) {
      text(src.slice(last, m.index)); last = re.lastIndex;
      if (m[1]) { stack.pop(); continue; }
      var attrs = m[3], node = { t: m[2], children: [] };
      if (m[2] === 'if') node.expr = (/value="\{\{\s*([\w.]+)\s*\}\}"/.exec(attrs) || [])[1];
      else { node.list = (/list="\{\{\s*([\w.]+)\s*\}\}"/.exec(attrs) || [])[1]; node.as = (/\bas="([\w]+)"/.exec(attrs) || [])[1]; }
      stack[stack.length - 1].children.push(node); stack.push(node);
    }
    text(src.slice(last)); return root;
  }
  function sub(s, scope, handlers) {
    s = s.replace(/\son(Click|Change|Input|KeyDown)="\{\{\s*([\w.]+)\s*\}\}"/g, function (_, ev, p) {
      var fn = lookup(scope, p); if (typeof fn !== 'function') return '';
      handlers.push(fn); return ' data-h-' + ev.toLowerCase() + '="' + (handlers.length - 1) + '"';
    });
    s = s.replace(/(\s)([\w:-]+)="\{\{\s*([\w.]+)\s*\}\}"/g, function (_, sp, name, p) {
      var v = lookup(scope, p);
      if (v === false || v == null) return '';
      if (v === true) return sp + name + '=""';
      return sp + name + '="' + esc(v) + '"';
    });
    return s.replace(/\{\{\s*([\w.]+)\s*\}\}/g, function (_, p) { var v = lookup(scope, p); return v == null || v === false ? '' : esc(v); });
  }
  function render(node, scope, handlers) {
    var out = '';
    for (var i = 0; i < node.children.length; i++) {
      var c = node.children[i];
      if (c.t === 'text') out += sub(c.s, scope, handlers);
      else if (c.t === 'if') { if (lookup(scope, c.expr)) out += render(c, scope, handlers); }
      else if (c.t === 'for') {
        var list = lookup(scope, c.list) || [];
        for (var j = 0; j < list.length; j++) { var sc = Object.create(scope); sc[c.as] = list[j]; out += render(c, sc, handlers); }
      }
    }
    return out;
  }

  /* One shared list of school types, levels and categories, so the Add school form, Home filters, public pages and Admin all agree. */
  var PYL = {
    public: ['Government', 'အစိုးရကျောင်း'], private: ['Private', 'ပုဂ္ဂလိကကျောင်း'], intl: ['International', 'နိုင်ငံတကာကျောင်း'], monastic: ['Monastic', 'ဘုန်းကြီးကျောင်း'],
    preschool: ['Preschool', 'မူကြို'], kg: ['Kindergarten (KG)', 'သူငယ်တန်း (KG)'], primary: ['Primary', 'မူလတန်း'], middle: ['Middle', 'အလယ်တန်း'], high: ['High', 'အထက်တန်း'],
    general: ['General education', 'ယေဘုယျ ပညာရေး'], english: ['English', 'အင်္ဂလိပ်စာ'], maths: ['Maths', 'သင်္ချာ'], science: ['Science', 'သိပ္ပံ'], myanmar: ['Myanmar language', 'မြန်မာစာ'], geography: ['Geography', 'ပထဝီဝင်'], history: ['History', 'သမိုင်း'], social: ['Geography & History', 'ပထဝီနှင့် သမိုင်း'],
    chinese: ['Chinese', 'တရုတ်စာ'], japanese: ['Japanese', 'ဂျပန်စာ'], korean: ['Korean', 'ကိုရီးယားစာ'], thai: ['Thai', 'ထိုင်းစာ'], french: ['French', 'ပြင်သစ်စာ'],
    computer: ['Computer', 'ကွန်ပျူတာ'], coding: ['Coding', 'ကုဒ်ရေးသားခြင်း'], music: ['Music', 'ဂီတ'], violin: ['Violin', 'တယော'], guitar: ['Guitar', 'ဂစ်တာ'], piano: ['Piano', 'ပီယာနို'], drums: ['Drums', 'ဒရမ်'],
    art: ['Art', 'ပန်းချီ'], dance: ['Dance', 'ကခုန်ခြင်း'], football: ['Football', 'ဘောလုံး'], basketball: ['Basketball', 'ဘတ်စကက်ဘော'], badminton: ['Badminton', 'ကြက်တောင်ရိုက်'], swimming: ['Swimming', 'ရေကူး'], chess: ['Chess', 'စစ်တုရင်'],
    ielts: ['IELTS', 'IELTS'], toefl: ['TOEFL', 'TOEFL'], sat: ['SAT', 'SAT'], ged: ['GED', 'GED'], igcse: ['IGCSE', 'IGCSE'], alevel: ['A-Level', 'A-Level'], skills: ['Life & job skills', 'အသက်မွေးဝမ်းကျောင်း ကျွမ်းကျင်မှု'],
    arts: ['Music & arts', 'ဂီတနှင့် အနုပညာ'], sports: ['Sports', 'အားကစား'], exam: ['Exam preparation', 'စာမေးပွဲ ပြင်ဆင်ရေး'], language: ['Other languages', 'အခြား ဘာသာစကား'],
    person: ['In person', 'ကိုယ်တိုင်တက်'], online: ['Online', 'အွန်လိုင်း'], both: ['In person and online', 'ကိုယ်တိုင်နှင့် အွန်လိုင်း']
  };
  window.PY = {
    types: ['public', 'private', 'intl'],
    levels: ['preschool', 'kg', 'primary', 'middle', 'high'],
    groups: [
      { en: 'School subjects', my: 'ကျောင်းသင်ရိုး ဘာသာရပ်များ', items: ['general', 'english', 'maths', 'science', 'myanmar', 'geography', 'history'] },
      { en: 'Languages', my: 'ဘာသာစကားများ', items: ['chinese', 'japanese', 'thai'] },
      { en: 'Computer', my: 'ကွန်ပျူတာ', items: ['computer', 'coding'] },
      { en: 'Music and arts', my: 'ဂီတနှင့် အနုပညာ', items: ['music', 'violin', 'guitar', 'piano', 'drums', 'art', 'dance'] },
      { en: 'Sports and games', my: 'အားကစားနှင့် ဂိမ်းများ', items: ['football', 'basketball', 'badminton', 'swimming', 'chess'] },
      { en: 'Exam preparation', my: 'စာမေးပွဲ ပြင်ဆင်ရေး', items: ['ielts', 'toefl', 'sat', 'ged', 'igcse', 'alevel'] },
      { en: 'Skills', my: 'လက်တွေ့ ကျွမ်းကျင်မှု', items: ['skills'] }
    ],
    occ: { student: ['Student', 'ကျောင်းသား/ကျောင်းသူ'], teacher: ['Teacher or tutor', 'ဆရာ/ဆရာမ'], guardian: ['Parent or guardian', 'မိဘ (သို့) အုပ်ထိန်းသူ'], business: ['Business owner', 'လုပ်ငန်းရှင်'], office: ['Office or company', 'ကုမ္ပဏီ ဝန်ထမ်း'], government: ['Government', 'အစိုးရ ဝန်ထမ်း'], engineer: ['Engineering or IT', 'အင်ဂျင်နီယာ/IT'], health: ['Health care', 'ကျန်းမာရေး'], freelance: ['Freelancer', 'အလွတ်တန်း'], other: ['Other', 'အခြား'] },
    study: { preschool: ['Preschool or KG', 'မူကြို/သူငယ်တန်း'], primary: ['Primary school', 'မူလတန်း'], middle: ['Middle school', 'အလယ်တန်း'], high: ['High school', 'အထက်တန်း'], college: ['College', 'ကောလိပ်'], university: ['University', 'တက္ကသိုလ်'] },
    occText: function (u, my) { if (!u || !u.occupation) return ''; var i = my ? 1 : 0, o = this.occ[u.occupation], t = u.occupation === 'other' && u.occupationOther ? u.occupationOther : (o ? o[i] : ''); return u.occupation === 'student' && this.study[u.studyLevel] ? t + ' · ' + this.study[u.studyLevel][i] : t; },
    // every city box on the site uses this one list (cities only, no townships)
    cities: [['Bagan', 'ပုဂံ'], ['Bago', 'ပဲခူး'], ['Bhamo', 'ဗန်းမော်'], ['Chauk', 'ချောက်'], ['Dawei', 'ထားဝယ်'], ['Hakha', 'ဟားခါး'], ['Hinthada', 'ဟင်္သာတ'], ['Hpa-An', 'ဘားအံ'], ['Hpakant', 'ဖားကန့်'], ['Insein', 'အင်းစိန်'], ['Kale', 'ကလေး'], ['Kalaw', 'ကလော'], ['Kawthaung', 'ကော့သောင်း'], ['Kengtung', 'ကျိုင်းတုံ'], ['Kyaikto', 'ကျိုက်ထို'], ['Kyaukme', 'ကျောက်မဲ'], ['Kyaukpyu', 'ကျောက်ဖြူ'], ['Lashio', 'လားရှိုး'], ['Loikaw', 'လွိုင်ကော်'], ['Magway', 'မကွေး'], ['Mandalay', 'မန္တလေး'], ['Mawlamyine', 'မော်လမြိုင်'], ['Meiktila', 'မိတ္ထီလာ'], ['Minbu', 'မင်းဘူး'], ['Mogok', 'မိုးကုတ်'], ['Monywa', 'မုံရွာ'], ['Myawaddy', 'မြဝတီ'], ['Myeik', 'မြိတ်'], ['Myingyan', 'မြင်းခြံ'], ['Myitkyina', 'မြစ်ကြီးနား'], ['Naypyitaw', 'နေပြည်တော်'], ['Nyaung-U', 'ညောင်ဦး'], ['Nyaungshwe', 'ညောင်ရွှေ'], ['Pakokku', 'ပခုက္ကူ'], ['Pathein', 'ပုသိမ်'], ['Pyay', 'ပြည်'], ['Pyin Oo Lwin', 'ပြင်ဦးလွင်'], ['Sagaing', 'စစ်ကိုင်း'], ['Sittwe', 'စစ်တွေ'], ['Tachileik', 'တာချီလိတ်'], ['Tamu', 'တမူး'], ['Taunggyi', 'တောင်ကြီး'], ['Taungoo', 'တောင်ငူ'], ['Thandwe', 'သံတွဲ'], ['Thanlyin', 'သန်လျင်'], ['Thaton', 'သထုံ'], ['Wakema', 'ဝါးခယ်မ'], ['Ye', 'ရေး'], ['Yenangyaung', 'ရေနံချောင်း'], ['Yangon', 'ရန်ကုန်']].sort(function (a, b) { return a[0].localeCompare(b[0]); }).concat([['Other', 'အခြားမြို့']]),
    city: function (k, my) { for (var i = 0; i < this.cities.length; i++) if (this.cities[i][0].toLowerCase() === String(k || '').trim().toLowerCase() || this.cities[i][1] === k) return my ? this.cities[i][1] : (this.cities[i][0] === 'Other' ? 'Other city' : this.cities[i][0]); return k || ''; },
    cityKey: function (k) { for (var i = 0; i < this.cities.length; i++) if (this.cities[i][0].toLowerCase() === String(k || '').trim().toLowerCase() || this.cities[i][1] === k) return this.cities[i][0]; return k || ''; },
    // older places typed their city by hand, often a township: this finds the city it belongs to ('' when we cannot tell)
    towns: { Mandalay: 'chanaye chanayay aungmyaytha aungmyetha mahaaungmy chanmyatha pyigyi amarapura patheingyi', Yangon: 'sanchaung kamayut kamaryut hlaing bahan tamwe yankin mayangon okkalapa thingangyun thingangkuun dagon shwepyith mingaladon mingalardon kyauktada pabedan lanmadaw latha ahlone kyimyindaing kyeemyindaing botahtaung botataung pazundaung mingalartaung mingalataung dawbon thaketa thakayta', Naypyitaw: 'zabuthiri ottarathiri pyinmana lewe tatkon dekkhinathiri pobbathiri zeyathiri zeyarthiri' },
    cityOf: function (text) {
      var k = this.cityKey(text), i, me = this; if (this.cities.some(function (c) { return c[0] === k; })) return k === 'Other' ? '' : k;
      var words = ' ' + String(text || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim() + ' ', flat = words.replace(/ /g, '');
      for (i = 0; i < this.cities.length; i++) if (this.cities[i][0] !== 'Other' && (words.indexOf(' ' + this.cities[i][0].toLowerCase().replace(/[^a-z]+/g, ' ') + ' ') >= 0 || String(text || '').indexOf(this.cities[i][1]) >= 0 && this.cities[i][1].length > 3)) return this.cities[i][0];
      return Object.keys(this.towns).filter(function (c) { return me.towns[c].split(' ').some(function (t) { return flat.indexOf(t) === 0 || flat.indexOf(t) > 0 && t.length > 6; }); })[0] || '';
    },
    // for the edit forms: the city from the list, and an old hand-typed township kept in the address instead
    place: function (city, address) {
      var me = this, k = this.cityKey(city), a = String(address || '').trim(), t = String(city || '').trim();
      if (!t || this.cities.some(function (c) { return c[0] === k; })) return { city: t ? k : '', address: a };
      return { city: me.cityOf(t) || me.cityOf(a), address: a.toLowerCase().indexOf(t.toLowerCase()) >= 0 ? a : (a ? a.replace(/[\s.,\u104a\u104b]+$/, '') + ', ' : '') + t };
    },
    // is a place shown to someone who chose this city? A place whose city we cannot tell is shown to everyone rather than hidden.
    inCity: function (x, sel) { if (!sel || /^(all|other)$/i.test(sel)) return true; var c = this.cityOf(x.city) || this.cityOf(x.address); return !c || c === this.cityKey(sel); },
    // Times are stored and chosen as 24-hour 'HH:MM'. People SEE them the way they like: Settings > Appearance, or automatically as their device shows times.
    clockPref: function () { try { var v = window.localStorage.getItem('pyinnyar.clock'); return v === '12' || v === '24' ? v : 'auto'; } catch (e) { return 'auto'; } },
    h12: function () {
      var v = this.clockPref(); if (v !== 'auto') return v === '12';
      if (this._h12 === undefined) { try { this._h12 = !/1[35]/.test(new Date(2026, 0, 5, 15, 0).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/[\u0660-\u0669\u1040-\u1049]/g, function (c) { return String(c.charCodeAt(0) & 15); })); } catch (e) { this._h12 = false; } }
      return this._h12;
    },
    time: function (t, my) {
      var m = /^(\d{1,2}):(\d\d)/.exec(String(t || '')); if (!m) return String(t || ''); var h = +m[1], dg = function (s) { return my ? String(s).replace(/\d/g, function (d) { return '\u1040\u1041\u1042\u1043\u1044\u1045\u1046\u1047\u1048\u1049'.charAt(+d); }) : String(s); };
      if (!this.h12()) return dg(('0' + h).slice(-2) + ':' + m[2]);
      var x = dg((h % 12 || 12) + ':' + m[2]); return my ? (h < 4 || h >= 19 ? 'ည ' : h < 12 ? 'မနက် ' : h < 16 ? 'နေ့လယ် ' : 'ညနေ ') + x : x + (h < 12 ? ' AM' : ' PM');
    },
    now: function (ts, my) { var q = new Date(ts); return this.time(q.getHours() + ':' + ('0' + q.getMinutes()).slice(-2), my); },
    // the same for times written inside a sentence, such as 'Weekdays 16:00-18:00'
    timeText: function (s, my) { var me = this; return this.h12() ? String(s || '').replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b(?!\s*[ap]\.?m)/gi, function (x) { return me.time(x, my); }) : String(s || ''); },
    // hour and minute lists for a 24-hour time box; box(value, set) -> what the template needs
    timeBox: function (v, set) {
      var p = /^(\d\d):(\d\d)$/.exec(v || '') || ['', '', ''], two = function (n) { return ('0' + n).slice(-2); }, hs = [{ v: '', label: '--' }], ms = [{ v: '', label: '--' }], i;
      for (i = 0; i < 24; i++) hs.push({ v: two(i), label: two(i) }); for (i = 0; i < 60; i += 5) ms.push({ v: two(i), label: two(i) });
      if (p[2] && +p[2] % 5) ms.push({ v: p[2], label: p[2] });
      return { h: p[1], m: p[2], hs: hs, ms: ms, setH: function (e) { var h = e.target.value; set(h ? h + ':' + (p[2] || '00') : ''); }, setM: function (e) { var m = e.target.value; set(m && p[1] ? p[1] + ':' + m : p[1] ? p[1] + ':00' : ''); } };
    },
    // keeps a page fresh by itself: runs fn again `ms` after the last answer, only while the page is on screen, and at once when it is opened again
    live: function (fn, ms) {
      var last = Date.now(), busy = false, go = function () { if (busy || document.hidden) return; busy = true; last = Date.now(); var end = function () { busy = false; last = Date.now(); }; try { var r = fn(); if (r && r.then) r.then(end, end); else end(); } catch (e) { end(); } };
      setInterval(function () { if (Date.now() - last >= ms) go(); }, 1000); document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - last > 3000) go(); });
    },
    cityOpts: function (my, cur) { var me = this, l = this.cities.map(function (c) { return { v: c[0], label: me.city(c[0], my) }; }); if (cur && !l.some(function (o) { return o.v === cur; })) l.unshift({ v: cur, label: cur }); return l; },
    // library: main tabs and what is inside each (same keys as LIBRARY in src/lib.js)
    lib: [
      { k: 'school', en: 'School', my: 'ကျောင်းစာ', items: ['preschool', 'kg', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'g9', 'g10', 'g11', 'g12', 'uni'] },
      { k: 'lang', en: 'Languages', my: 'ဘာသာစကား', items: ['myanmar', 'english', 'chinese', 'japanese', 'thai', 'korean'] },
      { k: 'hobby', en: 'Hobbies', my: 'ဝါသနာ', items: ['football', 'badminton', 'basketball', 'swimming', 'chess', 'music', 'guitar', 'piano', 'violin', 'art', 'dance', 'coding'] },
      { k: 'exam', en: 'Exams', my: 'စာမေးပွဲ', items: ['ielts', 'toefl', 'sat', 'ged', 'igcse', 'alevel'] },
      { k: 'story', en: 'Stories', my: 'ပုံပြင်', items: ['kids', 'folk', 'jataka', 'fantasy', 'horror', 'adventure', 'mystery', 'romance', 'comedy', 'scifi', 'historical', 'comic', 'short', 'novel', 'poem', 'bio', 'motive'] }
    ],
    libLabel: function (k, my) { var X = { preschool: ['Preschool', 'မူကြို'], kg: ['KG', 'သူငယ်တန်း'], uni: ['University', 'တက္ကသိုလ်'], myanmar: ['Burmese', 'မြန်မာ'], english: ['English', 'အင်္ဂလိပ်'], korean: ['Korean', 'ကိုရီးယား'], kids: ["Children's stories", 'ကလေးပုံပြင်'], folk: ['Folk tales', 'ရိုးရာပုံပြင်'], novel: ['Novels', 'ဝတ္ထု'], poem: ['Poems', 'ကဗျာ'], jataka: ['Buddhist stories', 'ဇာတ်တော်များ'], fantasy: ['Fantasy', 'စိတ်ကူးယဉ်'], horror: ['Horror', 'သရဲ/ထိတ်လန့်'], adventure: ['Adventure', 'စွန့်စားခန်း'], mystery: ['Mystery', 'စုံထောက်/လျှို့ဝှက်'], romance: ['Romance', 'အချစ်'], comedy: ['Funny', 'ဟာသ'], scifi: ['Science fiction', 'သိပ္ပံဝတ္ထု'], historical: ['Historical', 'သမိုင်းဝတ္ထု'], comic: ['Comics', 'ကာတွန်း'], short: ['Short stories', 'ဝတ္ထုတို'], bio: ['Life stories', 'အတ္ထုပ္ပတ္တိ'], motive: ['Motivation', 'စိတ်ခွန်အား'] }; if (X[k]) return X[k][my ? 1 : 0]; var g = /^g(\d+)$/.exec(k); if (g) return my ? 'အတန်း ' + g[1].replace(/\d/g, function (d) { return '၀၁၂၃၄၅၆၇၈၉'.charAt(+d); }) : 'Grade ' + g[1]; return this.label(k, my); },
    label: function (k, my) { var v = PYL[k]; return v ? v[my ? 1 : 0] : String(k); },
    has: function (k) { return !!PYL[k]; }
  };
  /* Burmese for the few strings that live in page templates as plain English (sidebar, Admin page).
     Runs after every render, only when the page language is Burmese. Exact words are replaced; numbers and names are kept. */
  var MY = {
    'Settings': 'ဆက်တင်များ', '+ Add your school': '+ ကျောင်း (သို့) သင်တန်း ထည့်မည်', 'About': 'အကြောင်း', 'Contact': 'ဆက်သွယ်ရန်', 'Privacy': 'ကိုယ်ရေးအချက်အလက်',
    'Home': 'ပင်မ', 'School': 'ကျောင်း', 'Profile': 'ပရိုဖိုင်', 'Admin': 'စီမံခန့်ခွဲရေး', 'Teacher': 'ဆရာ/ဆရာမ', 'Student': 'ကျောင်းသား/ကျောင်းသူ', 'Tuition': 'သင်တန်း',
    'Pyinnyar Admin': 'Pyinnyar စီမံခန့်ခွဲရေး', 'Pyin Nyar Admin': 'Pyin Nyar စီမံခန့်ခွဲရေး', 'Sign in with your admin email first.': 'စီမံခန့်ခွဲသူ အီးမေးလ်ဖြင့် အရင်ဝင်ပါ။', 'Go to Profile': 'ပရိုဖိုင်သို့ သွားမည်',
    'This account is not an admin.': 'ဤအကောင့်သည် စီမံခန့်ခွဲသူ မဟုတ်ပါ။', 'Log out': 'ထွက်မည်', 'Could not load. Check your connection.': 'မဖွင့်နိုင်ပါ။ အင်တာနက် ချိတ်ဆက်မှုကို စစ်ပါ။',
    'Overview': 'အနှစ်ချုပ်', 'Schools & tuition': 'ကျောင်းနှင့် သင်တန်းများ', 'ID cards': 'မှတ်ပုံတင်ကတ်များ', 'Accounts': 'အကောင့်များ', 'Children': 'ကလေးများ',
    'Schools & tuition waiting': 'စောင့်ဆိုင်းနေသော ကျောင်း/သင်တန်းများ', 'ID cards waiting': 'စစ်ရန်စောင့်နေသော မှတ်ပုံတင်ကတ်များ', 'Approved schools & tuition': 'အတည်ပြုပြီး ကျောင်း/သင်တန်းများ',
    'Teachers': 'ဆရာ/ဆရာမများ', 'Students': 'ကျောင်းသား/ကျောင်းသူများ', 'New accounts this week': 'ဤအပတ် အကောင့်သစ်များ', 'Rejected schools & tuition': 'ငြင်းပယ်ထားသော ကျောင်း/သင်တန်းများ',
    'Waiting': 'စောင့်ဆိုင်းနေသည်', 'Approved': 'အတည်ပြုပြီး', 'Rejected': 'ငြင်းပယ်ပြီး', 'All': 'အားလုံး', 'waiting': 'စောင့်နေသည်', 'approved': 'အတည်ပြုပြီး', 'rejected': 'ငြင်းပယ်ပြီး',
    'Note to the owner (sent by email if you reject)': 'ပိုင်ရှင်သို့ မှတ်ချက် (ငြင်းပယ်ပါက အီးမေးလ်ဖြင့် ပို့မည်)', 'Note to the person (shown to them if you reject)': 'သူတို့သို့ မှတ်ချက် (ငြင်းပယ်ပါက ပြမည်)',
    'Nothing here.': 'ဤနေရာတွင် မရှိသေးပါ။', 'No photo on file.': 'ဓာတ်ပုံ မရှိပါ။', 'The newest 200 accounts.': 'နောက်ဆုံး အကောင့် ၂၀၀ ခု။',
    'ID photos are private. Open one only when you are about to decide. After you approve or reject, the photos are deleted from our database.': 'မှတ်ပုံတင်ကတ် ဓာတ်ပုံများသည် ကိုယ်ပိုင်အချက်အလက် ဖြစ်သည်။ ဆုံးဖြတ်ရန်ရှိမှသာ ဖွင့်ကြည့်ပါ။ အတည်ပြု (သို့) ငြင်းပယ်ပြီးနောက် ဓာတ်ပုံကို ဒေတာဘေ့စ်မှ ဖျက်ပစ်မည်။',
    'Show details': 'အသေးစိတ် ပြမည်', 'Hide details': 'အသေးစိတ် ဖျောက်မည်', 'Hide pictures': 'ဓာတ်ပုံ ဖျောက်မည်', 'Edit details': 'အသေးစိတ် ပြင်မည်', 'Approve and email': 'အတည်ပြုပြီး အီးမေးလ်ပို့မည်',
    'Reject': 'ငြင်းပယ်မည်', 'Move back to waiting': 'စောင့်ဆိုင်းရန် ပြန်ထားမည်', 'Save changes': 'ပြင်ဆင်ချက် သိမ်းမည်', 'Cancel': 'မလုပ်တော့ပါ', 'Show ID photo': 'မှတ်ပုံတင်ဓာတ်ပုံ ပြမည်',
    'Hide ID photo': 'မှတ်ပုံတင်ဓာတ်ပုံ ဖျောက်မည်', 'Approve': 'အတည်ပြုမည်', 'Saved.': 'သိမ်းပြီးပါပြီ။', 'Moved back to waiting.': 'စောင့်ဆိုင်းရန် ပြန်ထားပြီးပါပြီ။', 'Could not update.': 'မပြင်နိုင်ပါ။',
    'Approved. The owner was emailed.': 'အတည်ပြုပြီးပါပြီ။ ပိုင်ရှင်ထံ အီးမေးလ် ပို့ပြီးပါပြီ။', 'Approved. Email could not be sent, tell them yourself.': 'အတည်ပြုပြီးပါပြီ။ အီးမေးလ် မပို့နိုင်ပါ၊ ကိုယ်တိုင် အသိပေးပါ။',
    'Rejected. The owner was emailed.': 'ငြင်းပယ်ပြီးပါပြီ။ ပိုင်ရှင်ထံ အီးမေးလ် ပို့ပြီးပါပြီ။', 'Rejected.': 'ငြင်းပယ်ပြီးပါပြီ။',
    'Owner name': 'ပိုင်ရှင်အမည်', 'Address and township': 'လိပ်စာနှင့် မြို့နယ်', 'Delete': 'ဖျက်မည်', 'Search': 'ရှာမည်', 'What it teaches': 'သင်ကြားသည်များ', 'How it is held': 'သင်ကြားပုံ', 'Type': 'အမျိုးအစား', 'Levels': 'အဆင့်များ', 'Subjects': 'ဘာသာရပ်များ', 'Grades': 'အတန်းများ', 'Teachers': 'ဆရာများ', 'Owner sign-in email': 'ပိုင်ရှင် ဝင်သည့် အီးမေးလ်', 'Name': 'အမည်', 'City': 'မြို့', 'Address': 'လိပ်စာ', 'Phone': 'ဖုန်း', 'Public email': 'အများမြင် အီးမေးလ်',
    'Website or Facebook': 'ဝက်ဘ်ဆိုက် (သို့) Facebook', 'Days and times': 'ရက်နှင့်အချိန်', 'Other (written by the owner)': 'အခြား (ပိုင်ရှင် ရေးထားသည်)', 'Fees': 'ကျောင်းလခ', 'Description': 'အကြောင်းအရာ',
    'Type (public or private)': 'အမျိုးအစား (public သို့ private)', 'Levels (kg, primary, middle, high)': 'အဆင့်များ (kg, primary, middle, high)', 'Held (person, online, both)': 'ပုံစံ (person, online, both)',
    'Grades (kg, 1 to 12)': 'အတန်းများ (kg, 1 မှ 12)'
  };
  var MYKEYS = { 'Name': 'အမည်', 'City': 'မြို့', 'Address': 'လိပ်စာ', 'Phone': 'ဖုန်း', 'Public email': 'အများမြင် အီးမေးလ်', 'Link': 'လင့်ခ်', 'Type': 'အမျိုးအစား', 'Levels': 'အဆင့်များ', 'Teaches': 'သင်ကြားသည်များ',
    'Held': 'ပုံစံ', 'Subjects': 'ဘာသာရပ်များ', 'Grades': 'အတန်းများ', 'Schedule': 'အချိန်ဇယား', 'Teachers': 'ဆရာ/ဆရာမများ', 'Other': 'အခြား', 'Fees': 'ကျောင်းလခ', 'About': 'အကြောင်း', 'Pictures': 'ဓာတ်ပုံများ', 'Account': 'အကောင့်' };
  function trMy(t) {
    if (MY[t]) return MY[t];
    if (/^Pyin ?[Nn]yar ပညာ/.test(t)) return null;
    var m;
    if ((m = /^(.*) \((\d+)\)$/.exec(t)) && MY[m[1]]) return MY[m[1]] + ' (' + m[2] + ')';
    if ((m = /^Approve all ready \((\d+)\)$/.exec(t))) return 'အဆင်သင့်ဖြစ်သည်များ အားလုံး အတည်ပြုမည် (' + m[1] + ')';
    if (/^Auto-check: /.test(t)) {
      var yn = { yes: 'ဟုတ်', no: 'မဟုတ်', 'n/a': 'မရှိ' };
      return t.replace('Auto-check: ', 'အလိုအလျောက် စစ်ဆေးမှု: ').replace('READY TO APPROVE', 'အတည်ပြုရန် အဆင်သင့်').replace('needs a look', 'ကိုယ်တိုင် ကြည့်ရန်လို')
        .replace('owner email verified', 'ပိုင်ရှင် အီးမေးလ် အတည်ပြုပြီး').replace('phone looks right', 'ဖုန်းနံပါတ် မှန်ပုံရ')
        .replace('address', 'လိပ်စာ').replace('registration photo', 'မှတ်ပုံတင် ဓာတ်ပုံ').replace('website opens', 'ဝက်ဘ်ဆိုက် ဖွင့်လို့ရ').replace('duplicate name', 'အမည်ထပ်နေ')
        .replace(/: (yes|no|n\/a)/g, function (x, k) { return ': ' + yn[k]; });
    }
    if ((m = /^Show pictures \((\d+)\)$/.exec(t))) return 'ဓာတ်ပုံ ပြမည် (' + m[1] + ')';
    if ((m = /^Approve (\d+) days$/.exec(t))) return m[1] + ' ရက် အတည်ပြုမည်';
    if ((m = /^Could not save: (.+)\. Check the fields\.$/.exec(t))) return 'မသိမ်းနိုင်ပါ: ' + m[1] + '။ ကွက်လပ်များကို စစ်ပါ။';
    if ((m = /^Note sent: (.*)$/.exec(t))) return 'ပို့ထားသော မှတ်ချက်: ' + m[1];
    if ((m = /^([A-Za-z ]+): (.*)$/.exec(t)) && MYKEYS[m[1]]) return MYKEYS[m[1]] + ': ' + m[2];
    if (/ · (sent|joined|by) | · ID: /.test(t) || /^(School|Tuition|Teacher|Student) · /.test(t)) {
      return t.replace(/^School · /, 'ကျောင်း · ').replace(/^Tuition · /, 'သင်တန်း · ').replace(/^Teacher · /, 'ဆရာ/ဆရာမ · ').replace(/^Student · /, 'ကျောင်းသား/ကျောင်းသူ · ')
        .replace(' · sent ', ' · ပို့သည့်ရက် ').replace(' · by ', ' · ပို့သူ ').replace(' · joined ', ' · ဝင်သည့်ရက် ').replace(' · ID: waiting', ' · မှတ်ပုံတင်: စောင့်နေသည်')
        .replace(' · ID: not added', ' · မှတ်ပုံတင်: မထည့်ရသေးပါ').replace(' · ID: approved', ' · မှတ်ပုံတင်: အတည်ပြုပြီး').replace(' · ID: rejected', ' · မှတ်ပုံတင်: ငြင်းပယ်ပြီး');
    }
    return null;
  }
  function applyI18n(root, lang) {
    if (lang !== 'my') return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n, list = [];
    while ((n = w.nextNode())) list.push(n);
    for (var i = 0; i < list.length; i++) {
      var node = list[i], raw = node.nodeValue, t = raw.trim();
      if (!t || !/[A-Za-z]/.test(t) || /^(SCRIPT|STYLE|TEXTAREA|OPTION)$/.test(node.parentNode.nodeName)) continue;
      var r = trMy(t); if (r && r !== t) node.nodeValue = raw.replace(t, r);
    }
  }
  /* A small "Done" message after every action that was saved. It watches our own POST requests, so new buttons get it without extra code. */
  var DONE = {
    add: ['Added', 'ထည့်ပြီးပါပြီ'], remove: ['Removed', 'ဖယ်ရှားပြီးပါပြီ'], del: ['Deleted', 'ဖျက်ပြီးပါပြီ'], save: ['Saved', 'သိမ်းပြီးပါပြီ'], sent: ['Sent', 'ပို့ပြီးပါပြီ'], applied: ['Applied. Please wait for the answer.', 'လျှောက်ပြီးပါပြီ။ အဖြေကို စောင့်ပါ။'],
    posted: ['Posted', 'တင်ပြီးပါပြီ'], tt: ['Added to the timetable', 'အချိန်ဇယားတွင် ထည့်ပြီးပါပြီ'], cal: ['Added to the calendar', 'ပြက္ခဒိန်တွင် ထည့်ပြီးပါပြီ'], ok: ['Approved', 'လက်ခံပြီးပါပြီ'], no: ['Declined', 'ငြင်းပယ်ပြီးပါပြီ'], done: ['Done', 'ပြီးပါပြီ']
  };
  function doneKey(p, b) {
    var a = String((b && b.action) || '');
    if (/^\/api\/(auth|ads|visit)|\/space\/messages$|\/me\/email-send-code$/.test(p) || a === 'part' || a === 'code' || (/\/admin\/library$/.test(p) && a === 'create')) return '';
    if (/\/admin\/library$/.test(p) && /^(publish|hide)$/.test(a)) return a === 'publish' ? 'add' : 'done';
    if (/^(approve|accept|publish)$/.test(a)) return 'ok'; if (/^(reject|decline)$/.test(a)) return 'no'; if (a === 'delete' || /-delete$/.test(p)) return 'del'; if (/^(remove|removePhoto|removeGuardian|leave|studentRemove)$/.test(a)) return 'remove';
    if (/enroll$/.test(p) || a === 'join') return 'applied'; if (/listings\/submit$|\/contact$/.test(p)) return 'sent'; if (/timetable$/.test(p)) return 'tt'; if (/schedule$/.test(p)) return 'cal'; if (/announce$|comments?$/.test(p)) return 'posted'; if (/marks$/.test(p)) return b && b.send ? 'sent' : 'save';
    if (/^(add|addPhoto|subjectAdd|sectionAdd|student)$/.test(a) && !(b && b.on === false)) return 'add'; if (/\/(classes|member)$/.test(p)) return 'done'; return 'save';
  }
  function toast(text) {
    var o = document.getElementById('py-toast'); if (o) o.remove(); o = document.createElement('div'); o.id = 'py-toast'; o.setAttribute('role', 'status');
    o.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 13l4.500 4.500L19 7"/></svg><span></span>'; o.lastChild.textContent = text; document.body.appendChild(o);
    window.__pyToast = { t: text, at: Date.now() }; setTimeout(function () { o.classList.add('out'); }, 2200); setTimeout(function () { o.remove(); }, 2600);
  }
  try {
    var realFetch = window.fetch;
    window.fetch = function (u, o) {
      var r = realFetch.apply(this, arguments);
      try {
        var p = typeof u === 'string' ? u.split('?')[0] : ''; if (o && String(o.method).toUpperCase() === 'POST' && /^\/api\//.test(p)) { var b = {}; try { b = JSON.parse(o.body); } catch (e) {} var k = doneKey(p, b); if (k) r.then(function (x) { return x.ok ? x.clone().json() : null; }).then(function (j) { if (j && j.ok !== false && !(j.error)) toast(DONE[k][document.documentElement.lang === 'my' ? 1 : 0]); }).catch(function () {}); }
      } catch (e) {} return r;
    };
    // an action that opens another page: show the message there
    window.addEventListener('pagehide', function () { var x = window.__pyToast; if (x && Date.now() - x.at < 1500) try { sessionStorage.setItem('py.toast', x.t); } catch (e) {} });
    window.addEventListener('pageshow', function () { try { var x = sessionStorage.getItem('py.toast'); if (x) { sessionStorage.removeItem('py.toast'); setTimeout(function () { toast(x); }, 300); } } catch (e) {} });
  } catch (e) {}
  var got = {};
  function ahead(u) { try { u = new URL(u, location.href); if (u.origin !== location.origin || /\/api\/|\.[a-z0-9]+$/i.test(u.pathname) || u.pathname === location.pathname || got[u.href]) return; got[u.href] = 1; var l = document.createElement('link'); l.rel = 'prefetch'; l.href = u.href; document.head.appendChild(l); } catch (e) {} }
  ['pointerover', 'touchstart'].forEach(function (n) { document.addEventListener(n, function (e) { var a = e.target && e.target.closest ? e.target.closest('a[href]') : null; if (a && a.target !== '_blank') ahead(a.href); }, { passive: true, capture: true }); });
  window.addEventListener('load', function () { var c = navigator.connection; if (c && (c.saveData || /2g/.test(c.effectiveType || ''))) return; setTimeout(function () { [].forEach.call(document.querySelectorAll('nav[aria-label="Main"] a[href]'), function (a, i) { if (i < 4) ahead(a.href); }); }, 2500); });
  function DCLogic(props) { this.props = props || {}; this.state = {}; this.__mounted = false; }
  DCLogic.prototype.setState = function (o) { Object.assign(this.state, o); if (this.__render && !this.__quiet) this.__render(); };
  window.DCLogic = DCLogic;

  /* Fluid click ripple wave on buttons and tappable links */
  document.addEventListener('pointerdown', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('button, a.py-set-row, nav[aria-label="Main"] a, .py-set-card a') : null;
    if (!el || el.disabled) return;
    var r = el.getBoundingClientRect();
    var size = Math.max(r.width, r.height) * 0.9;
    var sp = document.createElement('span');
    sp.className = 'py-ripple';
    sp.style.width = sp.style.height = size + 'px';
    sp.style.left = (e.clientX - r.left) + 'px';
    sp.style.top = (e.clientY - r.top) + 'px';
    el.appendChild(sp);
    setTimeout(function () { if (sp.parentNode) sp.parentNode.removeChild(sp); }, 560);
  }, { passive: true });

  /* Redraw by changing only what is different. The page used to be rebuilt from scratch on every refresh, which closed photo pickers,
     swallowed taps and made lists jump. Elements now stay in place, so an open picker, focus, scrolling and typing survive. */
  function alike(a, b) {
    if (a.nodeType !== b.nodeType) return false; if (a.nodeType !== 1) return true; if (a.className === 'py-ripple') return false; // the tap animation removes itself, never reuse it
    return a.tagName === b.tagName && a.id === b.id && a.getAttribute('type') === b.getAttribute('type') && a.getAttribute('placeholder') === b.getAttribute('placeholder') && a.getAttribute('aria-label') === b.getAttribute('aria-label') && a.getAttribute('data-k') === b.getAttribute('data-k');
  }
  function setVal(el, v) { if (v !== null && el.value !== v) { var f = document.activeElement === el, s = null, e = null; try { s = el.selectionStart; e = el.selectionEnd; } catch (x) {} el.value = v; if (f && s != null) try { el.setSelectionRange(s, e); } catch (x) {} } }
  function patch(a, b) {
    if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
    var i, at = b.attributes, old = a.attributes;
    for (i = old.length - 1; i >= 0; i--) if (!b.hasAttribute(old[i].name)) a.removeAttribute(old[i].name);
    for (i = 0; i < at.length; i++) if (a.getAttribute(at[i].name) !== at[i].value) a.setAttribute(at[i].name, at[i].value);
    var tag = a.tagName;
    if (tag === 'TEXTAREA') { setVal(a, b.getAttribute('value')); return; }
    if (tag === 'INPUT') { if (a.type !== 'file') setVal(a, b.getAttribute('value')); return; }
    morph(a, b);
    if (tag === 'SELECT') setVal(a, b.getAttribute('value'));
  }
  function morph(a, b) {
    var cur = a.firstChild, n = b.firstChild, nx, look, k;
    while (n) {
      nx = n.nextSibling;
      while (cur && cur.className === 'py-ripple') cur = cur.nextSibling;
      if (cur && alike(cur, n)) { patch(cur, n); cur = cur.nextSibling; }
      else {
        for (look = cur && cur.nextSibling, k = 0; look && k < 12 && !(look.nodeType === 1 && alike(look, n)); k++) look = look.nextSibling;
        if (look && k < 12 && n.nodeType === 1) { while (cur !== look) { var gone = cur; cur = cur.nextSibling; a.removeChild(gone); } patch(cur, n); cur = cur.nextSibling; }
        else { a.insertBefore(n, cur); fresh(n); }
      }
      n = nx;
    }
    while (cur) { var rest = cur; cur = cur.nextSibling; if (rest.className !== 'py-ripple') a.removeChild(rest); }
  }
  function fresh(n) { if (n.nodeType !== 1) return; var l = [n].concat([].slice.call(n.querySelectorAll('select[value],textarea[value]'))); for (var i = 0; i < l.length; i++) if (l[i].tagName === 'SELECT' || l[i].tagName === 'TEXTAREA') if (l[i].hasAttribute('value')) l[i].value = l[i].getAttribute('value'); }

  /* While a finger or the mouse button is down, wait with redrawing: leaving a text box can redraw the page, and a button that moves under the finger loses the tap. */
  var held = false, later = null;
  function release() { held = false; var fn = later; later = null; if (fn) fn(); }
  ['pointerdown', 'mousedown'].forEach(function (n) { document.addEventListener(n, function () { held = true; }, { capture: true, passive: true }); });
  ['pointerup', 'mouseup', 'pointercancel', 'dragend'].forEach(function (n) { document.addEventListener(n, function () { setTimeout(release, 80); }, { capture: true, passive: true }); });
  window.addEventListener('blur', release); document.addEventListener('click', function () { held = false; }, true);

  /* Every page and every screen inside a page (a tab, a class, a chat, a step) opens at the top, also after Back. A plain refresh of the same screen never moves the page. */
  function toTop() { try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); } catch (e) { window.scrollTo(0, 0); } }
  try { window.history.scrollRestoration = 'manual'; } catch (e) {}
  window.addEventListener('pageshow', function (e) { if (e.persisted) toTop(); });
  function screenOf(s) { return ['tab', 'section', 'view', 'role', 'step', 'cp', 'withE', 'mk', 'book', 'form', 'kind', 'done', 'sent'].map(function (k) { var v = s[k]; return v && typeof v === 'object' ? '1' : v === undefined || v === null ? '' : String(v); }).join('|'); }

  window.DC = {
    mount: function (Comp, templateSrc) {
      var inst = new Comp({}), tree = parse(templateSrc), root = document.getElementById('root'), handlers = [];
      function fixLinks(el) {
        var as = el.querySelectorAll('a[href]');
        for (var i = 0; i < as.length; i++) {
          var h = as[i].getAttribute('href');
          if (/\.dc\.html/.test(h)) as[i].setAttribute('href', h.replace(/Main\.dc\.html/, 'index.html').replace(/\.dc\.html/, '.html'));
        }
      }
      inst.__render = function () {
        if (held) { later = inst.__render; return; } later = null;
        handlers = []; inst.__dirty = false; var vals = inst.renderVals();
        var next = document.createElement('div'); next.innerHTML = render(tree, vals, handlers); fixLinks(next); applyI18n(next, inst.state.lang);
        morph(root, next);
        var scr = screenOf(inst.state); if (inst.__scr !== undefined && inst.__scr !== scr) toTop(); inst.__scr = scr;
        document.documentElement.lang = inst.state.lang || 'en';
      };
      ['click', 'change', 'input', 'keydown'].forEach(function (ev) {
        root.addEventListener(ev, function (e) {
          var t = e.target.closest ? e.target.closest('[data-h-' + ev + ']') : null;
          if (t && root.contains(t)) {
            // Typing keys must stay cheap: only refresh the handlers (a full template pass) for real actions, not for every letter.
            // The numbers in data-h-* belong to the page as it was drawn, so after typing redraw before a tap; a changed list keeps its value (no redraw) and its own handler.
            var fn = handlers[+t.getAttribute('data-h-' + ev)];
            if (inst.__dirty && ev === 'change') { var h2 = []; try { render(tree, inst.renderVals(), h2); if (h2.length === handlers.length) { handlers = h2; fn = h2[+t.getAttribute('data-h-change')]; } } catch (x) {} }
            else if (inst.__dirty && (ev === 'click' || (ev === 'keydown' && e.key === 'Enter'))) { try { held = false; inst.__render(); if (root.contains(t) && t.hasAttribute('data-h-' + ev)) fn = handlers[+t.getAttribute('data-h-' + ev)]; } catch (x) {} }
            if (fn) { if (ev === 'input') { inst.__quiet = true; inst.__dirty = true; } try { fn(e); } finally { inst.__quiet = false; } }
          }
        });
      });
      inst.__render();
    }
  };
})();
/* Admin link: the browser flag is only a hint. Ask the server now and then, and hide the link for anyone who is not an admin. */
(function () {
  try {
    if (window.localStorage.getItem('pyinnyar.admin') !== '1') return;
    var last = +window.sessionStorage.getItem('pyinnyar.admchk') || 0; if (Date.now() - last < 60000) return;
    window.sessionStorage.setItem('pyinnyar.admchk', String(Date.now()));
    fetch('/api/me', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.isAdmin) { window.localStorage.removeItem('pyinnyar.admin'); window.location.reload(); }
    }).catch(function () {});
  } catch (e) {}
})();
