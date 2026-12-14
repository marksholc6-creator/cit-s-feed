#!/usr/bin/env node
/**
 * Автоматический генератор YML/XML-фида всех семинаров сайта https://cit-s.ru/
 * ООО УЦ «СиАйТи» (CIT Consulting)
 *
 * Не требует внешних npm-пакетов (работает на стандартном Node.js >= 18).
 *
 * Примеры запуска:
 *   node generate-feed.js
 *   node generate-feed.js --out ./cit-s-seminars.yml
 *   node generate-feed.js --include-past
 *   node generate-feed.js --cache-dir ./cache
 */

const fs = require('fs');
const path = require('path');

const BASE_URL = 'https://cit-s.ru';
const DEFAULT_PICTURE = 'https://cit-s.ru/img/banner-1.jpg';

const OFFICIAL_TAGS = [
  { id: '1', hash: '14df614aaf40b4dbfb8506ffb134ed32', name: 'Бухгалтерский учет и налогообложение' },
  { id: '2', hash: '41c9a390a422dc25e734e8ebce6e37f5', name: 'Расчет заработной платы' },
  { id: '3', hash: 'd307fe7ff9092fd9163f31f99bdbb719', name: 'ВЭД и валютные операции' },
  { id: '4', hash: 'adb5a8bf8b2198b0cab89c80b7171068', name: 'Оптимизация налогообложения' },
  { id: '5', hash: '99ab9aac769a5f03397a0beeadfd4b05', name: 'Кадровое делопроизводство и трудовое законодательство' },
  { id: '6', hash: '6df14df486f97e4bb42644014bcae0c5', name: 'Для руководителя компании и юриста' },
  { id: '7', hash: '98df0ab5054445d89a0deb984a552f8e', name: 'Бюджетные и некоммерческие организации' },
  { id: '8', hash: 'bfb8df2b88568298ca3d45539fab6070', name: 'Для строительных компаний' },
  { id: '10', hash: 'e660f3f94e10418b43e1b84396c9d056', name: 'Упрощенная система налогообложения' }
];

const EXTRA_CATEGORIES = [
  { id: '11', name: 'Госзакупки и гособоронзаказ (44-ФЗ, 223-ФЗ, ГОЗ)' }
];

const WEBINAR_TAG_HASH = '894cc68bdd4dbb3b36d3513620d3d0d2';

function parseArgs(argv) {
  const opts = {
    out: path.join(__dirname, 'cit-s-seminars.yml'),
    cacheDir: null,
    offlineCacheOnly: false,
    onlyUpcoming: true,
    concurrency: 8
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out' && argv[i + 1]) opts.out = path.resolve(argv[++i]);
    else if (a === '--cache-dir' && argv[i + 1]) opts.cacheDir = path.resolve(argv[++i]);
    else if (a === '--offline-cache') opts.offlineCacheOnly = true;
    else if (a === '--only-upcoming') opts.onlyUpcoming = true;
    else if (a === '--include-past') opts.onlyUpcoming = false;
    else if (a === '--concurrency' && argv[i + 1]) opts.concurrency = Math.max(1, parseInt(argv[++i], 10) || 8);
  }
  return opts;
}

const win1251Decoder = new TextDecoder('windows-1251');

async function fetchPageHtml(url, cacheFile, offlineOnly) {
  if (cacheFile && fs.existsSync(cacheFile)) {
    // Используем свежий кэш (до 30 минут), чтобы повторный запуск не нагружал cit-s.ru
    const ageMs = Date.now() - fs.statSync(cacheFile).mtimeMs;
    if (offlineOnly || ageMs < 30 * 60 * 1000) {
      return win1251Decoder.decode(fs.readFileSync(cacheFile));
    }
  }
  const candidateUrls = url.startsWith('https://cit-s.ru')
    ? [url, url.replace(/^https:\/\//, 'http://')]
    : [url];

  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const targetUrl = candidateUrls[Math.min(attempt - 1, candidateUrls.length - 1)];
    try {
      const res = await fetch(targetUrl, {
        signal: AbortSignal.timeout(25000),
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7'
        }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${targetUrl}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (cacheFile) {
        fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
        fs.writeFileSync(cacheFile, buf);
      }
      return win1251Decoder.decode(buf);
    } catch (err) {
      lastErr = err;
      if (attempt < 3) await new Promise(r => setTimeout(r, 600 * attempt));
    }
  }
  if (cacheFile && fs.existsSync(cacheFile)) {
    return win1251Decoder.decode(fs.readFileSync(cacheFile));
  }
  throw lastErr;
}

function decodeHtmlEntities(str) {
  if (!str) return '';
  const named = {
    '&nbsp;': ' ',
    '&ensp;': ' ',
    '&emsp;': ' ',
    '&thinsp;': ' ',
    '&amp;': '&',
    '&quot;': '"',
    '&apos;': "'",
    '&#39;': "'",
    '&lt;': '<',
    '&gt;': '>',
    '&laquo;': '«',
    '&raquo;': '»',
    '&ndash;': '–',
    '&mdash;': '—',
    '&bull;': '•',
    '&middot;': '·',
    '&hellip;': '…',
    '&ldquo;': '“',
    '&rdquo;': '”',
    '&bdquo;': '„',
    '&lsquo;': '‘',
    '&rsquo;': '’',
    '&sbquo;': '‚',
    '&No;': '№',
    '&numero;': '№',
    '&sect;': '§',
    '&copy;': '©',
    '&reg;': '®',
    '&trade;': '™',
    '&times;': '×',
    '&minus;': '−',
    '&plusmn;': '±',
    '&deg;': '°',
    '&rub;': '₽',
    '&euro;': '€',
    '&shy;': '',
    '&zwj;': '',
    '&zwnj;': '',
    '&lrm;': '',
    '&rlm;': ''
  };
  let out = str.replace(/\r\n?/g, '\n');
  out = out.replace(/&[a-zA-Z0-9]+;/g, m => {
    if (m in named) return named[m];
    const low = m.toLowerCase();
    return low in named ? named[low] : m;
  });
  out = out.replace(/&#(\d+);/g, (_, dec) => {
    const code = parseInt(dec, 10);
    if (code === 8203 || code === 173 || code === 65279) return '';
    return code >= 32 ? String.fromCodePoint(code) : ' ';
  });
  out = out.replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
    const code = parseInt(hex, 16);
    if (code === 0x200b || code === 0xad || code === 0xfeff) return '';
    return code >= 32 ? String.fromCodePoint(code) : ' ';
  });
  // Strip XML-illegal control characters and zero-width spaces
  out = out.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\u200B\uFEFF]/g, '');
  return out;
}

function stripTagsToText(html) {
  return decodeHtmlEntities((html || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeXml(str) {
  return decodeHtmlEntities(String(str || ''))
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapCdata(html) {
  const safe = String(html || '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\u200B\uFEFF]/g, '')
    .replace(/]]>/g, ']]]]><![CDATA[>');
  return `<![CDATA[\n${safe}\n]]>`;
}

/**
 * Очищает грязный HTML из визуального редактора до чистого семантического HTML без инлайн-стилей и внешних ссылок
 */
function sanitizeProgramHtml(rawHtml) {
  if (!rawHtml) return '';
  let h = rawHtml;

  // Удаляем скрипты, стили, формы, комментарии и кнопки записи
  h = h.replace(/<!--[\s\S]*?-->/g, '');
  h = h.replace(/<(script|style|form|input|textarea|button|select|iframe|object|spacer)\b[\s\S]*?<\/\1>/gi, '');
  h = h.replace(/<(input|spacer|meta|link|hr)\b[^>]*\/?>/gi, '');
  h = h.replace(/<a\b[^>]*class=["']?btn-reg["']?[^>]*>[\s\S]*?<\/a>/gi, '');
  h = h.replace(/<a\b[^>]*href=["']#reg["'][^>]*>[\s\S]*?<\/a>/gi, '');

  // Удаляем картинки из тела описания (фото лектора уходит в тег <picture>)
  h = h.replace(/<img\b[^>]*\/?>/gi, '');

  // Разворачиваем ссылки <a ...>текст</a> -> текст (в YML-фидах запрещены ссылки в <description>)
  h = h.replace(/<\/?a\b[^>]*>/gi, '');

  // Заменяем div/font/span: span и font полностью разворачиваем, div превращаем в p если нужно или разворачиваем
  h = h.replace(/<\/?(span|font|nobr|u|tbody|thead)\b[^>]*>/gi, '');

  // Нормализуем заголовки h1/h2 внутри описания в h3
  h = h.replace(/<h[12]\b[^>]*>/gi, '<h3>').replace(/<\/h[12]>/gi, '</h3>');

  const allowedBlockAndInline = new Set(['p', 'h3', 'h4', 'ul', 'ol', 'li', 'strong', 'b', 'em', 'i', 'br', 'table', 'tr', 'td', 'th']);
  h = h.replace(/<(\/?)([a-zA-Z0-9]+)\b[^>]*>/g, (full, slash, tag) => {
    const t = tag.toLowerCase();
    if (t === 'div') return slash ? '</p>' : '<p>';
    if (t === 'b') return slash ? '</strong>' : '<strong>';
    if (t === 'i') return slash ? '</em>' : '<em>';
    if (t === 'br') return slash ? '' : '<br>';
    if (!allowedBlockAndInline.has(t)) return '';
    return `<${slash}${t}>`;
  });

  // Декодируем HTML-сущности текста, сохраняя наши чистые HTML-теги
  h = h.split(/(<[^>]+>)/g).map(part => {
    if (part.startsWith('<') && part.endsWith('>')) return part;
    return decodeHtmlEntities(part)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }).join('');

  // Убираем вложенные <p><p> и пустые теги
  for (let pass = 0; pass < 4; pass++) {
    h = h.replace(/<p>\s*<(p|h3|h4|ul|ol|table)>/gi, '<$1>');
    h = h.replace(/<\/(p|h3|h4|ul|ol|table)>\s*<\/p>/gi, '</$1>');
    h = h.replace(/<(strong|em|h3|h4|li|td|th)>\s*<\/\1>/gi, '');
    h = h.replace(/<p>(?:\s|<br>)*<\/p>/gi, '');
    h = h.replace(/<ul>\s*<\/ul>/gi, '');
    h = h.replace(/<ol>\s*<\/ol>/gi, '');
    h = h.replace(/<tr>\s*<\/tr>/gi, '');
    h = h.replace(/<table>\s*<\/table>/gi, '');
    h = h.replace(/(?:<br>\s*){3,}/gi, '<br><br>');
  }

  // Форматируем отступы между блочными тегами и убираем крайние <br>
  h = h
    .replace(/[ \t]+/g, ' ')
    .replace(/^(?:\s*<br>\s*)+/i, '')
    .replace(/(?:\s*<br>\s*)+$/i, '')
    .replace(/>\s+</g, '>\n<')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return h;
}

function parseDateRange(dateRaw) {
  const matches = [...String(dateRaw || '').matchAll(/(\d{2})\.(\d{2})\.(\d{4})/g)];
  if (matches.length === 0) return null;
  const toIso = m => `${m[3]}-${m[2]}-${m[1]}`;
  const startIso = toIso(matches[0]);
  const endIso = matches.length > 1 ? toIso(matches[matches.length - 1]) : startIso;
  const startObj = new Date(`${startIso}T00:00:00Z`);
  const endObj = new Date(`${endIso}T00:00:00Z`);
  const days = Math.max(1, Math.round((endObj - startObj) / 86400000) + 1);
  const display = matches.length > 1
    ? `${matches[0][0]} - ${matches[matches.length - 1][0]}`
    : matches[0][0];
  return { startIso, endIso, days, display };
}

function parsePrices(priceRaw) {
  // На cit-s.ru две цены пишутся через пробел или слэш ("9000  12200", "16500 / 19500"), либо с разделителем тысяч ("78 900")
  const tokens = String(priceRaw || '').match(/\d{4,6}|\d{1,3}[ \u00A0]\d{3}(?!\d)/g) || [];
  const nums = tokens
    .map(t => parseInt(t.replace(/\s+/g, ''), 10))
    .filter(n => Number.isFinite(n) && n >= 500 && n <= 1000000);
  const uniqueSorted = [...new Set(nums)].sort((a, b) => a - b);
  if (uniqueSorted.length === 0) return { basePrice: 0, onlinePrice: null, offlinePrice: null };
  if (uniqueSorted.length === 1) {
    return { basePrice: uniqueSorted[0], onlinePrice: null, offlinePrice: null };
  }
  return {
    basePrice: uniqueSorted[0],
    onlinePrice: uniqueSorted[0],
    offlinePrice: uniqueSorted[uniqueSorted.length - 1]
  };
}

function classifyCategory(docId, title, plainText, tagMembership) {
  if (/(?:44-ФЗ|223-ФЗ|госзакуп|гособоронзаказ|(?:^|[^А-Яа-яЁё])ГОЗ(?=$|[^А-Яа-яЁё])|контрактн\S*\s+систем)/i.test(title)) {
    return '11';
  }
  const tags = (tagMembership.get(docId) || []).filter(id => id !== '9');
  // Приоритет узких рубрик над широкой рубрикой "1" (Бухучет)
  const priority = ['10', '8', '7', '6', '5', '4', '3', '2', '1'];
  for (const p of priority) {
    if (tags.includes(p)) return p;
  }
  if (/бюджетн\S*\s+(?:сфер|учрежд|организац)|некоммерческ/i.test(title)) return '7';
  if (/строительн|застройщик|подряд/i.test(title)) return '8';
  if (/(?:^|[^А-Яа-яЁё])УСН(?=$|[^А-Яа-яЁё])|упрощенн\S*\s+систем/i.test(title)) return '10';
  if (/(?:^|[^А-Яа-яЁё])ВЭД(?=$|[^А-Яа-яЁё])|валютн|внешнеэкономич|тамож|импорт|экспорт/i.test(title)) return '3';
  if (/зарплат|заработн\S*\s+плат|оплат\S*\s+труда|6-НДФЛ/i.test(title)) return '2';
  if (/кадров|трудов\S*\s+(?:законодательств|отношен|договор|кодекс)|КЭДО|отпуск|работник|персонал|воинск\S*\s+учет/i.test(title)) return '5';
  if (/дроблени|оптимизац\S*\s+налог/i.test(title)) return '4';
  if (/договорн\S*\s+работ|правовое\s+регулирован|руководител|директор/i.test(title)) return '6';
  return '1';
}

function extractTimeAndDuration(plainText, days) {
  // 1. Явное время проведения ("Время проведения семинара: с 10:00 до 17:00" или "время проведения: 10.00-17.00")
  const explicitMatch =
    plainText.match(/время\s+проведения[^0-9]{0,30}(\d{1,2})[:.](\d{2})\s*(?:до|[-–—])\s*(\d{1,2})[:.](\d{2})/i) ||
    plainText.match(/(?:^|\s)с\s*(09|10|11)[:.](\d{2})\s*до\s*(1[3-8])[:.](\d{2})(?=$|\D)/i) ||
    plainText.match(/(?:^|\D)(09|10|11)[:.](\d{2})\s*[-–—]\s*(1[4-8])[:.](\d{2})(?=$|\D)/);

  let timeRange = '10:00 - 17:00';
  let hoursPerDay = 8; // стандартный 1-дневный семинар (8 ак. часов)

  if (explicitMatch) {
    const h1 = parseInt(explicitMatch[1], 10);
    const m1 = parseInt(explicitMatch[2], 10);
    const h2 = parseInt(explicitMatch[3], 10);
    const m2 = parseInt(explicitMatch[4], 10);
    const spanHours = (h2 + m2 / 60) - (h1 + m1 / 60);
    if (spanHours >= 2 && spanHours <= 10) {
      timeRange = `${String(h1).padStart(2, '0')}:${String(m1).padStart(2, '0')} - ${String(h2).padStart(2, '0')}:${String(m2).padStart(2, '0')}`;
      // Перевод дневного расписания в академические часы (стандарт ДПО: 10:00-14:00 = 5 ак.ч / 4 астр.ч; 10:00-17:00 с обедом = 8 ак.ч)
      if (spanHours <= 4.5) hoursPerDay = Math.round(spanHours);
      else hoursPerDay = 8;
    }
  } else {
    // Проверяем сумму академических часов по блокам ("Блок 1 ... (2 академических часа)")
    const blockHours = [...plainText.matchAll(/\((\d{1,2})\s*академическ\w+\s+час\w*\)/gi)]
      .map(m => parseInt(m[1], 10));
    if (blockHours.length >= 2) {
      const sum = blockHours.reduce((a, b) => a + b, 0);
      if (sum >= 3 && sum <= 16) hoursPerDay = sum;
    }
  }

  const totalHours = hoursPerDay * days;
  return { timeRange, totalHours };
}

function extractFormatVenueAndType(rawTitle, plainText, prices, isWebinarTagged, days) {
  const hasStar = /^\s*\*/.test(rawTitle);
  const cleanTitle = rawTitle.replace(/^\s*\*+\s*/, '').replace(/\s+/g, ' ').trim();

  // Город
  let city = 'Москва';
  if (/(?:^|[^А-Яа-яЁё])Сочи(?=$|[^А-Яа-яЁё])/i.test(cleanTitle)) city = 'Сочи';
  else if (/Санкт-Петербург|(?:^|[^А-Яа-яЁё])СПб(?=$|[^А-Яа-яЁё])/i.test(cleanTitle)) city = 'Санкт-Петербург';

  // Адрес / место очного проведения
  let venue = '';
  const venuePatterns = [
    /Место проведения:\s*(м\.[^<\n]{10,160}?отель\s*[«"]?Будапешт[»"]?)/i,
    /Мы ждем Вас по адресу:\s*([^\n]{15,160}?\))/i,
    /(г\.\s*Москва,\s*гостиница\s*[«"]Измайлово[»"][^.\n]{0,100})/i,
    /(г\.\s*Москва,\s*Ленинградский\s*проспект,\s*д\.?\s*68[^.\n]{0,90})/i,
    /Место проведения:\s*([^\n]{15,150})/i
  ];
  for (const re of venuePatterns) {
    const m = plainText.match(re);
    if (m) {
      venue = m[1].replace(/\s+/g, ' ').replace(/[.;,\s]+$/, '').trim();
      break;
    }
  }

  const mentionsWebinarOnly = /Время проведения вебинара/i.test(plainText);
  const mentionsOnline = /онлайн[\s-]*трансляц|участие в трансляции|вебинар/i.test(plainText) || hasStar || isWebinarTagged;
  const hasTwoPrices = Boolean(prices.onlinePrice && prices.offlinePrice);
  const hasPhysicalVenue = Boolean(venue) || hasTwoPrices;

  let format = 'Очно и онлайн (вебинар)';
  if ((mentionsWebinarOnly || hasStar || isWebinarTagged) && !hasPhysicalVenue) {
    format = 'Онлайн (вебинар)';
  } else if (hasPhysicalVenue && !mentionsOnline && !hasTwoPrices) {
    format = 'Очно';
  }

  let eduType = 'Семинар';
  if (/конференц/i.test(cleanTitle) || /ежегодная.*конференция/i.test(plainText)) {
    eduType = 'Конференция';
  } else if (format === 'Онлайн (вебинар)') {
    eduType = 'Вебинар';
  } else if (days >= 2) {
    eduType = 'Курс повышения квалификации';
  }

  let certificate = 'Сертификат CIT Consulting / Сертификат ИПБ России (в зачет ежегодного повышения квалификации)';
  if (/диплом\w*\s+о\s+проф(?:ессиональной\s+)?переподготовке/i.test(plainText)) {
    certificate = 'Сертификат участия / Удостоверение о повышении квалификации / Диплом о профессиональной переподготовке';
  } else if (/удостоверени\w+\s+о\s+повышении\s+квалификации/i.test(plainText)) {
    certificate = 'Удостоверение о повышении квалификации / Сертификат CIT Consulting';
  }

  return { cleanTitle, city, venue, format, eduType, certificate };
}

function extractProgramModules(sanitizedHtml) {
  // Извлекаем нумерованные разделы программы ("1. ...", "2. ...", "Блок 1. ...", "Сессия I ...") для <param name="План">
  const modules = [];
  const plainLines = sanitizedHtml
    .replace(/<\/(p|h3|h4|li|tr)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .split('\n')
    .map(l => decodeHtmlEntities(l).replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const headingRe = /^(?:(?:Блок|Модуль|Раздел|Тема|День)\s*\d+[.:)\s-]+|Сессия\s+[IVX\d]+[.:)\s–-]+|(\d{1,2})\.\s+)(.{8,180})$/i;
  const stopFooterRe = /^(?:Ведет\s+семинар|Вас\s+консультирует|Лектор\s*:|Время\s+проведения|Стоимость\s+участия|ГАРАНТИЯ|Выберите\s+удобный\s+формат|Очное\s+участие|Трансляция$|УЧАСТИЕ\s+В\s+ОНЛАЙН|Мы\s+ждем\s+Вас|Место\s+проведения)/i;
  let current = null;

  for (const line of plainLines) {
    if (/^(Москва\s+Место проведения|1\.\s*Москва|2\.\s*Онлайн трансляция)/i.test(line)) {
      current = null;
      continue;
    }
    if (stopFooterRe.test(line)) {
      current = null;
      continue;
    }
    const hm = line.match(headingRe);
    if (hm) {
      const num = hm[1] ? parseInt(hm[1], 10) : modules.length + 1;
      // Отсекаем случайные подпункты вроде годов или больших чисел
      if (hm[1] && (num < 1 || num > 25)) continue;
      current = { title: line.slice(0, 160), items: [] };
      modules.push(current);
    } else if (current && current.items.length < 6 && line.length >= 10 && line.length <= 220) {
      current.items.push(line);
    }
  }
  return modules.slice(0, 20);
}

function parseSeminarDetail(row, detailHtml, tagMembership, webinarSet, todayIso) {
  const outerM = detailHtml.match(/<div style="padding-left:20px;[^"]*">([\s\S]*?)<hr width=100%\s+noshade\s+size=1\s+color="#778899">/i);
  const block = outerM ? outerM[1] : detailHtml;

  const h2M = block.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
  const h3M = block.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
  const rawTitle = stripTagsToText(h2M ? h2M[1] : row.title) || row.title;
  const rawDate = stripTagsToText(h3M ? h3M[1] : row.dateRaw) || row.dateRaw;

  const dateInfo = parseDateRange(rawDate) || parseDateRange(row.dateRaw);

  // Извлекаем карточку #eaeff4 и убираем её из тела программы
  const cardM = block.match(/<div style="margin:\s*2em 0;padding:\s*1em;background:\s*#eaeff4;">([\s\S]*?)<\/div>/i);
  let lectorFromCard = '';
  let priceFromCard = '';
  if (cardM) {
    const lm = cardM[1].match(/Лектор:\s*<\/strong>([\s\S]*?)<br>/i);
    if (lm) lectorFromCard = stripTagsToText(lm[1]);
    const pm = cardM[1].match(/Стоимость участия[^<]*<\/strong>([\s\S]*?)руб/i);
    if (pm) priceFromCard = stripTagsToText(pm[1]);
  }

  const prices = parsePrices(priceFromCard || row.priceRaw);
  const lector = (lectorFromCard || row.lector || 'Эксперт CIT Consulting').replace(/\s+/g, ' ').trim();

  // Ищем изображение лектора/семинара внутри блока
  let picture = DEFAULT_PICTURE;
  const imgMatches = [...block.matchAll(/<img\b[^>]*src=["']([^"']+)["']/gi)].map(m => m[1].trim());
  for (const src of imgMatches) {
    if (/arrow-button|px\.gif|logo\.gif/i.test(src)) continue;
    if (/^https?:\/\//i.test(src)) {
      picture = src;
      break;
    } else if (src.startsWith('/')) {
      picture = `${BASE_URL}${src}`;
      break;
    }
  }

  // Собираем HTML тела без заголовков даты/названия и без плашки #eaeff4
  let bodyRaw = block
    .replace(/<h3[\s\S]*?<\/h3>/i, '')
    .replace(/<h2[\s\S]*?<\/h2>/i, '')
    .replace(/<div style="margin:\s*2em 0;padding:\s*1em;background:\s*#eaeff4;">[\s\S]*?<\/div>/i, '');

  const plainBody = stripTagsToText(bodyRaw);
  const days = dateInfo ? dateInfo.days : 1;
  const { timeRange, totalHours } = extractTimeAndDuration(plainBody, days);
  const { cleanTitle, city, venue, format, eduType, certificate } = extractFormatVenueAndType(
    rawTitle,
    plainBody,
    prices,
    webinarSet.has(row.id),
    days
  );
  const categoryId = classifyCategory(row.id, cleanTitle, plainBody, tagMembership);

  let cleanProgramHtml = sanitizeProgramHtml(bodyRaw);

  // Формируем единый информативный блок параметров мероприятия вверху/внизу HTML-описания
  const summaryItems = [];
  if (dateInfo) summaryItems.push(`<li><strong>Даты проведения:</strong> ${escapeXml(dateInfo.display)} (${escapeXml(timeRange)})</li>`);
  summaryItems.push(`<li><strong>Продолжительность:</strong> ${totalHours} ак. ч. (${days} дн.)</li>`);
  summaryItems.push(`<li><strong>Формат участия:</strong> ${escapeXml(format)}</li>`);
  if (venue) {
    summaryItems.push(`<li><strong>Место проведения:</strong> ${escapeXml(venue)}</li>`);
  } else if (format !== 'Онлайн (вебинар)') {
    summaryItems.push(`<li><strong>Город проведения:</strong> ${escapeXml(city)}</li>`);
  }
  if (lector) summaryItems.push(`<li><strong>Лектор:</strong> ${escapeXml(lector)}</li>`);
  if (prices.onlinePrice && prices.offlinePrice) {
    summaryItems.push(`<li><strong>Стоимость участия:</strong> онлайн — ${prices.onlinePrice} руб., очно — ${prices.offlinePrice} руб.</li>`);
  } else if (prices.basePrice > 0) {
    summaryItems.push(`<li><strong>Стоимость участия:</strong> ${prices.basePrice} руб.</li>`);
  }
  summaryItems.push(`<li><strong>Документ об окончании:</strong> ${escapeXml(certificate)}</li>`);

  const summaryHtml = `<h3>Информация о мероприятии</h3>\n<ul>\n${summaryItems.join('\n')}\n</ul>`;
  const includedHtml =
    `<h3>В стоимость участия входит</h3>\n` +
    `<ul>\n` +
    `<li>авторские методические материалы лектора;</li>\n` +
    `<li>сертификат CIT Consulting (для профессиональных бухгалтеров — возможность зачета часов ИПБ России);</li>\n` +
    `<li>гарантированный ответ лектора на вопросы участников (в том числе присланные заранее на citcons@ya.ru);</li>\n` +
    (format === 'Онлайн (вебинар)'
      ? `<li>онлайн-трансляция с живым общением с лектором и доступом к записи.</li>\n`
      : `<li>для очных участников: комплект для записей, кофе-брейки и обед; для онлайн-участников: живая трансляция с чатом и записью.</li>\n`) +
    `</ul>`;

  const fullDescriptionHtml = [summaryHtml, cleanProgramHtml, includedHtml].filter(Boolean).join('\n\n');
  const modules = extractProgramModules(cleanProgramHtml);

  const isAvailable = dateInfo ? dateInfo.endIso >= todayIso : true;

  return {
    id: row.id,
    available: isAvailable,
    name: cleanTitle,
    url: `${BASE_URL}/content/doc${row.id}.html`,
    price: prices.basePrice,
    onlinePrice: prices.onlinePrice,
    offlinePrice: prices.offlinePrice,
    currencyId: 'RUR',
    categoryId,
    picture,
    vendor: 'CIT Consulting',
    dateInfo,
    timeRange,
    totalHours,
    days,
    format,
    eduType,
    city,
    venue,
    lector,
    certificate,
    descriptionHtml: fullDescriptionHtml,
    modules
  };
}

function formatCatalogDate(dateObj) {
  // Московское время (UTC+3) в формате YYYY-MM-DD HH:mm
  const msk = new Date(dateObj.getTime() + 3 * 3600 * 1000);
  const yyyy = msk.getUTCFullYear();
  const mm = String(msk.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(msk.getUTCDate()).padStart(2, '0');
  const hh = String(msk.getUTCHours()).padStart(2, '0');
  const mi = String(msk.getUTCMinutes()).padStart(2, '0');
  return {
    ymlDate: `${yyyy}-${mm}-${dd} ${hh}:${mi}`,
    todayIso: `${yyyy}-${mm}-${dd}`
  };
}

function buildYmlXml(offers, ymlDate) {
  const allCategories = [...OFFICIAL_TAGS, ...EXTRA_CATEGORIES];
  const lines = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push(`<yml_catalog date="${escapeXml(ymlDate)}">`);
  lines.push('  <shop>');
  lines.push('    <name>CIT Consulting</name>');
  lines.push('    <company>ООО УЦ «СиАйТи»</company>');
  lines.push(`    <url>${BASE_URL}/</url>`);
  lines.push('    <email>citcons@yandex.ru</email>');
  lines.push('    <currencies>');
  lines.push('      <currency id="RUR" rate="1"/>');
  lines.push('    </currencies>');
  lines.push('    <categories>');
  for (const cat of allCategories) {
    lines.push(`      <category id="${escapeXml(cat.id)}">${escapeXml(cat.name)}</category>`);
  }
  lines.push('    </categories>');
  lines.push('    <offers>');

  for (const o of offers) {
    lines.push(`      <offer id="${escapeXml(o.id)}" available="${o.available ? 'true' : 'false'}">`);
    lines.push(`        <name>${escapeXml(o.name)}</name>`);
    lines.push(`        <url>${escapeXml(o.url)}</url>`);
    lines.push(`        <price>${o.price}</price>`);
    lines.push(`        <currencyId>${o.currencyId}</currencyId>`);
    lines.push(`        <categoryId>${escapeXml(o.categoryId)}</categoryId>`);
    lines.push(`        <picture>${escapeXml(o.picture)}</picture>`);
    lines.push(`        <vendor>${escapeXml(o.vendor)}</vendor>`);
    lines.push('        <store>false</store>');
    lines.push('        <pickup>false</pickup>');
    lines.push('        <delivery>false</delivery>');
    lines.push(`        <description>${wrapCdata(o.descriptionHtml)}</description>`);

    if (o.dateInfo) {
      lines.push(`        <param name="Дата начала">${escapeXml(o.dateInfo.startIso)}</param>`);
      lines.push(`        <param name="Дата окончания">${escapeXml(o.dateInfo.endIso)}</param>`);
      lines.push(`        <param name="Даты проведения">${escapeXml(o.dateInfo.display)}</param>`);
      lines.push(`        <param name="Ближайшая дата">${escapeXml(o.dateInfo.startIso)}</param>`);
    }
    lines.push(`        <param name="Время проведения">${escapeXml(o.timeRange)}</param>`);
    lines.push(`        <param name="Продолжительность" unit="час">${o.totalHours}</param>`);
    lines.push(`        <param name="Продолжительность (дни)">${o.days}</param>`);
    lines.push(`        <param name="Формат обучения">${escapeXml(o.format)}</param>`);
    lines.push(`        <param name="Тип обучения">${escapeXml(o.eduType)}</param>`);
    lines.push(`        <param name="Город">${escapeXml(o.city)}</param>`);
    if (o.venue) {
      lines.push(`        <param name="Место проведения">${escapeXml(o.venue)}</param>`);
    }
    if (o.lector) {
      lines.push(`        <param name="Преподаватель">${escapeXml(o.lector)}</param>`);
    }
    if (o.onlinePrice && o.offlinePrice) {
      lines.push(`        <param name="Стоимость онлайн-участия" unit="руб.">${o.onlinePrice}</param>`);
      lines.push(`        <param name="Стоимость очного участия" unit="руб.">${o.offlinePrice}</param>`);
    }
    lines.push(`        <param name="Документ об окончании">${escapeXml(o.certificate)}</param>`);

    for (let idx = 0; idx < o.modules.length; idx++) {
      const mod = o.modules[idx];
      const modBody = mod.items.length > 0 ? mod.items.join('; ') : mod.title;
      lines.push(`        <param name="План" order="${idx + 1}" unit="${escapeXml(mod.title)}">${escapeXml(modBody)}</param>`);
    }

    lines.push('      </offer>');
  }

  lines.push('    </offers>');
  lines.push('  </shop>');
  lines.push('</yml_catalog>');
  return lines.join('\n') + '\n';
}

async function main() {
  const opts = parseArgs(process.argv);
  const { ymlDate, todayIso } = formatCatalogDate(new Date());

  console.log(`[1/4] Загрузка расписания семинаров с ${BASE_URL}/ ...`);
  const homeCache = opts.cacheDir ? path.join(opts.cacheDir, 'home.html') : null;
  const homeHtml = await fetchPageHtml(`${BASE_URL}/`, homeCache, opts.offlineCacheOnly);

  // Парсим строки главной таблицы расписания
  const rowRe = /<tr class="sp"\s+valign="top">([\s\S]*?)<\/tr>/gi;
  const homeRows = [];
  const seenIds = new Set();
  let m;
  while ((m = rowRe.exec(homeHtml)) !== null) {
    const block = m[1];
    const urlM = block.match(/href="(\/content\/doc(\d+)\.html)"/i);
    if (!urlM || urlM[2] === '609') continue;
    const id = urlM[2];
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const tds = [...block.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(x => x[1]);
    const titleM = block.match(/<font class=["']?tema["']?[^>]*>([\s\S]*?)<\/font>/i);
    homeRows.push({
      id,
      dateRaw: stripTagsToText(tds[0] || ''),
      title: stripTagsToText(titleM ? titleM[1] : (tds[1] || '')),
      priceRaw: stripTagsToText(tds[2] || ''),
      lector: stripTagsToText(tds[3] || '')
    });
  }

  if (homeRows.length === 0) {
    throw new Error('Не удалось найти семинары на главной странице cit-s.ru — генерация прервана.');
  }

  console.log(`[2/4] Загрузка тематических рубрик (${OFFICIAL_TAGS.length + 1} тегов)...`);
  const tagMembership = new Map();
  for (const tag of OFFICIAL_TAGS) {
    const tagCache = opts.cacheDir ? path.join(opts.cacheDir, 'tags', `tag_${tag.id}.html`) : null;
    try {
      const th = await fetchPageHtml(`${BASE_URL}/?tag=${tag.hash}`, tagCache, opts.offlineCacheOnly);
      const ids = [...new Set([...th.matchAll(/\/content\/doc(\d+)\.html/gi)].map(x => x[1]).filter(x => x !== '609'))];
      for (const id of ids) {
        if (!tagMembership.has(id)) tagMembership.set(id, []);
        tagMembership.get(id).push(tag.id);
      }
    } catch (e) {
      console.warn(`  Предупреждение: не удалось загрузить рубрику ${tag.name}: ${e.message}`);
    }
  }

  const webinarSet = new Set();
  try {
    const webCache = opts.cacheDir ? path.join(opts.cacheDir, 'tags', 'tag_9.html') : null;
    const wh = await fetchPageHtml(`${BASE_URL}/?tag=${WEBINAR_TAG_HASH}`, webCache, opts.offlineCacheOnly);
    for (const wm of wh.matchAll(/\/content\/doc(\d+)\.html/gi)) {
      if (wm[1] !== '609') webinarSet.add(wm[1]);
    }
  } catch (_) {}

  console.log(`[3/4] Загрузка и парсинг ${homeRows.length} карточек семинаров...`);
  const detailsById = new Map();
  const queue = [...homeRows];

  async function worker() {
    while (queue.length > 0) {
      const row = queue.shift();
      const detailCache = opts.cacheDir ? path.join(opts.cacheDir, `doc${row.id}.html`) : null;
      const html = await fetchPageHtml(`${BASE_URL}/content/doc${row.id}.html`, detailCache, opts.offlineCacheOnly);
      const parsed = parseSeminarDetail(row, html, tagMembership, webinarSet, todayIso);
      detailsById.set(row.id, parsed);
    }
  }

  await Promise.all(Array.from({ length: opts.concurrency }, () => worker()));

  let offers = homeRows
    .map(r => detailsById.get(r.id))
    .filter(o => o && o.price > 0);

  if (opts.onlyUpcoming) {
    offers = offers.filter(o => o.available);
  }

  console.log(`[4/4] Сборка YML-файла (${offers.length} семинаров, актуальных сегодня: ${offers.filter(o => o.available).length})...`);
  const xml = buildYmlXml(offers, ymlDate);

  fs.mkdirSync(path.dirname(opts.out), { recursive: true });
  const tmpOut = `${opts.out}.tmp`;
  fs.writeFileSync(tmpOut, xml, 'utf8');
  fs.renameSync(tmpOut, opts.out);

  console.log(`Готово! YML-фид сохранен: ${opts.out} (${(Buffer.byteLength(xml, 'utf8') / 1024).toFixed(1)} КБ)`);
}

main().catch(err => {
  console.error('Ошибка генерации YML-фида:', err);
  process.exit(1);
});
