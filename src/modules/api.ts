import Utils from "./utils"
var xml2js = require('xml2js')
import { config } from "../../package.json";
import Requests from "./requests";

export default class API {
  public utils: Utils;
  public requests: Requests;
  // ReadPaper 제거됨
  public Info: { crossref: Function, connectedpapers: Function, semanticscholar: Function, unpaywall: Function, arXiv: Function };
  
  constructor(utils: Utils) {
    this.utils = utils
    this.requests = new Requests()
    this.Info = {
      crossref: (item: any) => {
        const types: any = {
          "journal-article": "journalArticle",
          "report": "report",
          "posted-content": "preprint",
          "book-chapter": "bookSection"
        }
        let references: ItemBaseInfo[] = item.reference?.map((item: any) => {
          let identifiers
          let url: string | undefined
          let text: string
          let textInfo: any = {}
          if (item.unstructured) {
            text = item.unstructured
            textInfo = this.utils.refText2Info(text)
          } else {
            if (
              item["article-title"] &&
              item.year &&
              item.author
            ) {
              text = `${item.author} et al., ${item.year}, ${item["article-title"]}`
            } else {
              let textArray = []
              for (let key in item) {
                textArray.push(`${key}: ${item[key]}`)
              }
              text = textArray.join("; ")
            }
          }
          if (item.DOI) {
            identifiers = { DOI: item.DOI }
            url = this.utils.identifiers2URL(identifiers)
          }
          let info: ItemBaseInfo = {
            identifiers: identifiers || textInfo!.identifiers || {},
            title: item["article-title"],
            authors: [item?.author],
            year: item.year,
            text: text,
            type: types[item.type] || "journalArticle",
            url: textInfo?.url || url
          }
          return info
        })
        const refCount = item["is-referenced-by-count"]
        let info: ItemInfo = {
          identifiers: { DOI: item.DOI },
          authors: item?.author?.map((i: any) => i.family),
          title: Array.isArray(item.title) ? item.title[0] : item.title,
          year: item.published && item.published["date-parts"][0][0],
          type: types[item.type] || "journalArticle",
          text: item.title[0],
          url: item.URL,
          abstract: item.abstract,
          publishDate: item.published && item.published["date-parts"][0].join("-"),
          source: item.source.toLowerCase(),
          primaryVenue: item["container-title"] ? item["container-title"][0] : [],
          references: references,
          tags: [
            ...(refCount && refCount > 0 ? [{
              text: refCount,
              color: "#2fb8cb",
              tip: "is-referenced-by-count"
            }] : []),
          ]
        }
        return info
      },
      connectedpapers: (item: any) => {
        let info: ItemInfo = {
          identifiers: { DOI: item.doiInfo.doi },
          authors: item?.authors?.map((i: any) => i[0].name),
          title: item.title.text,
          year: item.year.text,
          type: "journalArticle",
          text: item.title.text,
          url: item.doiInfo.doiUrl,
          abstract: item.paperAbstract.text,
          source: "connectedpapers",
          primaryVenue: item.venue.text,
          references: [],
          tags: [
            { text: item.citationStats.numCitations, tip: "citationStats.numCitations", color: "rgba(53, 153, 154, 0.5)" },
            { text: item.citationStats.numReferences, tip: "citationStats.numReferences", color: "rgba(53, 153, 154, 0.75)" }
          ]
        }
        return info
      },
      semanticscholar(data: any) {
        let info: ItemInfo = {
          identifiers: { DOI: data.externalIds?.DOI || data.DOI },
          title: data.title,
          authors: data.authors?.map((i: any) => i.name) || [],
          year: data.year,
          publishDate: data.publicationDate,
          abstract: data.abstract,
          source: "semanticscholar",
          type: "journalArticle",
          tags: data.fieldsOfStudy || [],
          primaryVenue: data.journal?.name || data.venue,
          url: data.url
        }
        return info
      },
      unpaywall(data: any) {
        const types: any = {
          "journal-article": "journalArticle",
          "report": "report",
          "posted-content": "preprint",
          "book-chapter": "bookSection"
        }
        let info: ItemInfo = {
          identifiers: { DOI: data.DOI },
          authors: data.z_authors.map((i: any) => i.family),
          title: data.title,
          year: data.year,
          type: types[data.genre],
          primaryVenue: data.journal_name,
          source: "unpaywall",
          publishDate: data.published_date,
          abstract: undefined
        }
        return info
      },
      arXiv: (data: any) => {
        let info: ItemInfo = {
          identifiers: { arXiv: data.arXiv },
          title: data.title[0].replace(/\n/g, ""),
          year: data.year,
          authors: data.author.map((e: any) => e.name[0]),
          abstract: data.summary[0].replace(/\n/g, ""),
          url: this.utils.identifiers2URL({ arXiv: data.arXiv }),
          type: "preprint",
          tags: data.category.map((e: any) => e["$"].term),
          publishDate: data.published && data.published[0],
          primaryVenue: data["arxiv:comment"] && data["arxiv:comment"][0]["_"].replace(/\n/g, "")
        }
        return info
      }
    }
  }

  // Helper to get headers with API Key
  private getSemanticScholarHeaders() {
    // @ts-ignore
    const apiKey = Zotero.Prefs.get(`${config.addonRef}.semanticscholar.apikey`) as string;
    if (apiKey && apiKey.trim() !== "") {
      return { "x-api-key": apiKey };
    }
    return {};
  }

  // For DOI
  async getDOIBaseInfo(DOI: string): Promise<ItemBaseInfo | undefined> {
    const routes: any = {
      semanticscholar: `https://api.semanticscholar.org/graph/v1/paper/DOI:${DOI}?fields=title,year,authors,externalIds,url`,
      unpaywall: `https://api.unpaywall.org/v2/${DOI}?email=ZoteroReference@polygon.org`
    }
    for (let route in routes) {
      let response = await this.requests.get(routes[route], "json", route === 'semanticscholar' ? this.getSemanticScholarHeaders() : {})
      if (response && !response.error) {
        if(route === 'semanticscholar') response.DOI = DOI;
        return this.Info[route as keyof typeof this.Info](response) as ItemBaseInfo
      }
    }
  }

  /**
   * From semanticscholar API (Official Graph API)
   * @param DOI 
   */
  async getDOIInfoBySemanticscholar(DOI: string): Promise<ItemInfo | undefined> {
    const api = `https://api.semanticscholar.org/graph/v1/paper/DOI:${DOI}?fields=title,authors,abstract,year,journal,fieldsOfStudy,venue,publicationDate,externalIds,url`
    let response = await this.requests.get(api, "json", this.getSemanticScholarHeaders())
    
    if (response && !response.error) {
      return this.Info.semanticscholar(response)
    }
  }

  async getDOIInfoByCrossref(DOI: string): Promise<ItemInfo | undefined> {
    const crossrefApi = `https://api.crossref.org/works/${DOI}/transform/application/vnd.citationstyles.csl+json`
    let response = await this.requests.get(crossrefApi)
    if (response) {
      response.DOI = DOI
      let info: ItemInfo = this.Info.crossref(response)
      return info
    }
  }

  async getDOIRelatedArray(DOI: string, limit: number = 20): Promise<ItemBaseInfo[] | undefined> {
    // 1. Resolve Paper ID using Graph API (DOI -> PaperId)
    const resolveApi = `https://api.semanticscholar.org/graph/v1/paper/DOI:${DOI}?fields=paperId`
    let resolveRes = await this.requests.get(resolveApi, "json", this.getSemanticScholarHeaders())
    
    if (!resolveRes || resolveRes.error || !resolveRes.paperId) {
       return undefined;
    }

    const paperId = resolveRes.paperId;
    
    const api = `https://api.semanticscholar.org/graph/v1/paper/${paperId}/citations?fields=title,year,authors,abstract,contexts&limit=${limit}`
    let response = await this.requests.get(api, "json", this.getSemanticScholarHeaders())

    if (response && response.data) {
      let arr: ItemInfo[] = response.data.map((item: any) => {
        let i = item.citingPaper; // The paper citing the current paper
        let info: ItemInfo = {
          title: i.title,
          identifiers: { DOI: i.externalIds?.DOI },
          year: i.year,
          text: i.title,
          type: "journalArticle",
          authors: i.authors?.map((e: any) => e.name) || [],
          abstract: i.abstract
        }
        if (item.contexts && item.contexts.length > 0) {
           info.description = item.contexts.join("\n")
        }
        return info
      })
      return arr
    }
  }

  // For arXiv
  async getArXivInfo(arXiv: string) {
    const api = `https://export.arxiv.org/api/query?id_list=${arXiv}`
    let response = await this.requests.get(
      api,
      "application/xhtml+xml"
    )
    if (response) {
      let data = (await xml2js.parseStringPromise(response))?.feed?.entry[0]
      if (data) {
        data.arXiv = arXiv
        return this.Info.arXiv(data)
      }
    }
  }

  // For title
  async getTitleInfoByCrossref(title: string): Promise<ItemInfo | undefined> {
    const api = `https://api.crossref.org/works?query=${title}`
    let response = await this.requests.get(api)
    if (response) {
      const skipTypes = ["component"]
      let item = response.message.items.filter((e: any) => skipTypes.indexOf(e.type) == -1)[0]
      let info = this.Info.crossref(item) as ItemInfo
      return info
    }
  }

  async getTitleInfoByConnectedpapers(text: string): Promise<ItemInfo | undefined> {
    let title = text
    if (this.utils.isDOI(text)) {
      let DOI = text
      let res = await this.requests.get(
        `https://rest.connectedpapers.com/id_translator/doi/${DOI}`
      )
      title = res.title
    }
    const api = `https://rest.connectedpapers.com/search/${escape(title)}/1`
    let response = await this.requests.post(api)
    if (response) {
      if (response?.results?.length) {
        let item = response.results[0]
        let info = this.Info.connectedpapers(item) as ItemInfo
        return info
      }
    }
  }
}