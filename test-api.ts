// test-api.ts
/// <reference path="./typing/global.d.ts" />

import fetch from 'node-fetch';
// @ts-ignore
global.fetch = fetch;

// Zotero 객체 Mocking (가짜 객체 생성)
// @ts-ignore
global.Zotero = {
  Prefs: {
    get: (key: string) => {
      // API Key가 필요한 경우 아래 따옴표 안에 키를 입력하세요.
      if (key.includes("apikey")) return ""; 
      return null;
    }
  },
  Promise: {
    delay: (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
  }
};

// 모듈 임포트
import API from './src/modules/api';
import Utils from './src/modules/utils';

async function runTest() {
  console.log("🚀 Starting Semantic Scholar API Test...");

  try {
    const utils = new Utils();
    const api = new API(utils);

    // Requests 모듈의 get 메서드를 node-fetch로 대체
    api.requests.get = async (url: string, type: string = "json", headers: any = {}) => {
      console.log(`\n📡 Requesting: ${url}`);
      const response = await fetch(url, { headers });
      if (!response.ok) {
        throw new Error(`HTTP Error: ${response.status}`);
      }
      if (type === 'json') return await response.json();
      return await response.text();
    };

    // 테스트할 논문 DOI (Nature)
    const testDOI = "10.1038/s41586-020-2649-2";
    
    console.log(`\n🔍 Fetching info for DOI: ${testDOI}`);
    const result = await api.getDOIInfoBySemanticscholar(testDOI);

    if (result) {
      console.log("\n✅ Test PASSED! Result:");
      console.log("===================================================");
      console.log(`Title:   ${result.title}`);
      console.log(`Author:  ${result.authors?.join(", ")}`);
      console.log(`Year:    ${result.year}`);
      console.log(`Venue:   ${result.primaryVenue}`);
      console.log(`Desc:    ${result.abstract ? result.abstract.substring(0, 100) + "..." : "No Abstract"}`);
      console.log("===================================================");
    } else {
      console.error("\n❌ Test FAILED: No data received.");
    }

  } catch (error) {
    console.error("\n❌ Test ERROR:", error);
  }
}

runTest();