const soap = require('soap');

const PROXY_WSDL = 'http://localhost:8000/wsdl?wsdl';

async function runClient() {
  try {
    const client = await soap.createClientAsync(PROXY_WSDL);

    console.log('--- 1. Запрос getValutes ---');
    const [valutesResponse] = await client.getValutesAsync({});
    const valutesData = JSON.parse(valutesResponse.result);
    console.log(JSON.stringify(valutesData, null, 2));

    console.log('\n--- 2. Запрос getValute (R01010, с 01.03.2023 по 15.03.2023) ---');
    const [valuteResponse] = await client.getValuteAsync({
      code: 'R01010',
      fromDate: '01.03.2023',
      toDate: '15.03.2023'
    });
    const valuteDynamicData = JSON.parse(valuteResponse.result);
    console.log(JSON.stringify(valuteDynamicData, null, 2));

  } catch (error) {
    console.error('Ошибка на стороне клиента:', error.message);
  }
}

runClient();