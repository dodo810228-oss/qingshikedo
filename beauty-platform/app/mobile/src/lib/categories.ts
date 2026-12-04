export const HOME_CATEGORIES = [
  { code: 'hair_wash', label: '洗髮', img: require('../../assets/img/1634449571010-02389ed0f9b0.jpg') },
  { code: 'hair_cut', label: '剪髮', img: require('../../assets/img/1562322140-8baeececf3df.jpg') },
  { code: 'hair_color', label: '染燙', img: require('../../assets/img/1522337360788-8b13dee7a37e.jpg') },
  { code: 'nail', label: '美甲', img: require('../../assets/img/1604654894610-df63bc536371.jpg') },
  { code: 'lash_brow', label: '美睫', img: require('../../assets/img/1487412947147-5cebf100ffc2.jpg') },
  { code: 'facial', label: '臉部', img: require('../../assets/img/1570172619644-dfd03ed5d881.jpg') },
] as const;

// 上線城市：新竹市＋竹北（之後改為手機定位）
export const DEFAULT_AREA = { label: '新竹市・竹北', lat: 24.8066, lng: 120.9900, radiusM: 15000 };
