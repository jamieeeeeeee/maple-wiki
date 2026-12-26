import { defineConfig } from 'vitepress'

export default defineConfig({
  title: '楓之谷知識庫',
  description: '以主題專欄整理的楓之谷個人知識庫。',
  lang: 'zh-TW',
  appearance: true,
  themeConfig: {
    sidebar: [
      {
        text: '每周每日清單',
        items: [
          { text: '例行功課', link: '/routine-checklist' },
        ],
      },
      {
        text: '遊戲系統',
        items: [
          { text: '公會城個人研究', link: '/guild-castle' },
          { text: '傳授技能與角色卡', link: '/link-skills-and-union' },
          { text: '靈魂武器', link: '/soul-weapon' },
          { text: '專業技術名匠速成', link: '/profession-training' },
        ],
      },
      {
        text: '主題專欄',
        items: [
          { text: '練等地圖推薦', link: '/training-maps' },
          { text: '職業攻略', link: '/class-guides' },
          { text: 'BOSS 資訊索引', link: '/boss-index' },
          { text: '實用工具', link: '/tools' },
          { text: '楓之谷交易最佳化計算機', link: '/trade-calculator' },
        ],
      },
    ],
    sidebarMenuLabel: '主題導覽',
    outline: { level: [2, 3], label: '本頁目錄' },
    darkModeSwitchLabel: '外觀',
    lightModeSwitchTitle: '切換至淺色模式',
    darkModeSwitchTitle: '切換至深色模式',
    returnToTopLabel: '回到頂端',
    skipToContentLabel: '跳至主要內容',
    docFooter: { prev: '上一篇', next: '下一篇' },
    notFound: {
      title: '找不到頁面',
      quote: '請返回首頁或使用搜尋查找文章。',
      linkLabel: '返回首頁',
      linkText: '返回首頁',
    },
    search: {
      provider: 'local',
      options: {
        miniSearch: {
          options: {
            tokenize: (text) => {
              const segmenter = new Intl.Segmenter('zh-TW', { granularity: 'word' })
              return Array.from(segmenter.segment(text))
                .filter(({ isWordLike }) => isWordLike)
                .map(({ segment }) => segment)
            },
          },
        },
        translations: {
          button: { buttonText: '搜尋文章', buttonAriaLabel: '搜尋文章' },
          modal: {
            displayDetails: '切換搜尋結果摘要',
            resetButtonTitle: '清除搜尋',
            backButtonTitle: '關閉搜尋',
            noResultsText: '找不到相符的內容',
            footer: {
              selectText: '開啟',
              navigateText: '切換結果',
              closeText: '關閉',
            },
          },
        },
      },
    },
  },
})
