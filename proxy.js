const http = require('http');
const fs = require('fs');
const path = require('path');
const soap = require('soap');

const CBR_WSDL = 'https://www.cbr.ru/DailyInfoWebServ/DailyInfo.asmx?WSDL';
const PORT = 8000;

// User-Agent
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

// Один клиент на всё время работы сервера
let cbrClient = null;

async function getCbrClient() {
  if (!cbrClient) {
    cbrClient = await soap.createClientAsync(CBR_WSDL, {
      wsdl_options: {
        headers: { 'User-Agent': UA }
      }
    });
  }
  return cbrClient;
}

function ensureArray(item) {
  if (!item) return [];
  return Array.isArray(item) ? item : [item];
}

function parseInputDate(dateStr) {
  if (!dateStr) return new Date().toISOString();

  // Поддержка формата DD.MM.YYYY
  if (/^\d{2}\.\d{2}\.\d{4}$/.test(dateStr)) {
    const [day, month, year] = dateStr.split('.');
    return new Date(`${year}-${month}-${day}T00:00:00Z`).toISOString();
  }

  const parsed = new Date(dateStr);
  if (isNaN(parsed.getTime())) {
    throw new Error(`Некорректный формат даты: ${dateStr}`);
  }
  return parsed.toISOString();
}

function formatOutputDate(dateInput) {
  const d = new Date(dateInput);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}.${month}.${year}`;
}

const serviceImplementation = {
  CbrProxyService: {
    CbrProxyPort: {
      getValutes: async function () {
        try {
          const client = await getCbrClient();
          const nowIso = new Date().toISOString();

          const [cursResponse, enumResponse] = await Promise.all([
            client.GetCursOnDateXMLAsync(
              { On_date: nowIso },
              { headers: { 'User-Agent': UA } }
            ),
            client.EnumValutesXMLAsync(
              { Seld: false },
              { headers: { 'User-Agent': UA } }
            )
          ]);

          const cursResult = cursResponse[0]?.GetCursOnDateXMLResult;
          const enumResult = enumResponse[0]?.EnumValutesXMLResult;

          const cursList = ensureArray(cursResult?.ValuteData?.ValuteCursOnDate);
          const enumList = ensureArray(enumResult?.ValuteData?.EnumValutes);

          // Сопоставляем внутренний код валюты (Vcode, например R01010) с названием и цифровым кодом
          const enumMapByVchar = {};
          const enumMapByVnum = {};

          for (const item of enumList) {
            const vcode = item.Vcode ? String(item.Vcode).trim() : '';
            const vname = item.Vname ? String(item.Vname).trim() : '';
            const vchar = item.VcharCode ? String(item.VcharCode).trim() : '';
            const vnum = item.VnumCode ? String(item.VnumCode).trim() : '';

            if (vchar) enumMapByVchar[vchar] = { code: vcode, name: vname };
            if (vnum) enumMapByVnum[vnum] = { code: vcode, name: vname };
          }

          const output = cursList.map((curs) => {
            const chCode = curs.VchCode ? String(curs.VchCode).trim() : '';
            const numCode = curs.Vcode ? String(curs.Vcode).trim() : '';

            const matched = enumMapByVchar[chCode] || enumMapByVnum[numCode] || {};

            const code = matched.code || numCode || chCode;
            const name = matched.name || (curs.Vname ? String(curs.Vname).trim() : '');
            const value = parseFloat(String(curs.Vcurs).replace(',', '.'));

            return {
              code: code,
              name: name,
              value: value
            };
          });

          return {
            result: JSON.stringify(output)
          };
        } catch (error) {
          console.error('Ошибка в getValutes:', error.message);
          throw error;
        }
      },

      getValute: async function (args) {
        try {
          const client = await getCbrClient();

          const fromDateIso = parseInputDate(args.fromDate);
          const toDateIso = parseInputDate(args.toDate);
          const valutaCode = String(args.code).trim();

          const [dynamicResponse] = await client.GetCursDynamicXMLAsync(
            {
              FromDate: fromDateIso,
              ToDate: toDateIso,
              ValutaCode: valutaCode
            },
            { headers: { 'User-Agent': UA } }
          );

          const dynamicResult = dynamicResponse?.GetCursDynamicXMLResult;
          const dynamicList = ensureArray(dynamicResult?.ValuteData?.ValuteCursDynamic);

          const output = dynamicList.map((item) => {
            return {
              date: formatOutputDate(item.CursDate),
              value: parseFloat(String(item.Vcurs).replace(',', '.'))
            };
          });

          return {
            result: JSON.stringify(output)
          };
        } catch (error) {
          console.error('Ошибка в getValute:', error.message);
          throw error;
        }
      }
    }
  }
};

const wsdlXml = fs.readFileSync(path.join(__dirname, 'service.wsdl'), 'utf8');

const server = http.createServer((req, res) => {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
});

server.listen(PORT, () => {
  soap.listen(server, '/wsdl', serviceImplementation, wsdlXml, () => {
    console.log(`SOAP Прокси-сервер запущен: http://localhost:${PORT}/wsdl?wsdl`);
  });
});
