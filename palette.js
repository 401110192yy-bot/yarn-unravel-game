// Exact vibrant knit-yarn color palette calibrated from gameplay reference
(function (global) {
  const PALETTE = {
    red: {
      name: '红',
      main: '#EA3E4A',
      light: '#FF707A',
      dark: '#B8212C',
      deep: '#87141D',
      flange: '#F24D59',
      flangeDark: '#B3242F',
    },
    cyan: {
      name: '青',
      main: '#2ABAE8',
      light: '#6BD8FA',
      dark: '#1689B5',
      deep: '#0E5F82',
      flange: '#36C4F0',
      flangeDark: '#1783AD',
    },
    yellow: {
      name: '黄',
      main: '#F5C428',
      light: '#FFE066',
      dark: '#C9950E',
      deep: '#946A05',
      flange: '#F9CF3E',
      flangeDark: '#BF8D0F',
    },
    green: {
      name: '绿',
      main: '#27A857',
      light: '#5AD484',
      dark: '#18783B',
      deep: '#0F5227',
      flange: '#33B864',
      flangeDark: '#1A7A3D',
    },
    peach: {
      name: '杏',
      main: '#E3A782',
      light: '#F7C9AC',
      dark: '#BA7C56',
      deep: '#8C5738',
      flange: '#EBB390',
      flangeDark: '#B37652',
    },
    orange: {
      name: '橙',
      main: '#F47A24',
      light: '#FFA259',
      dark: '#C4550C',
      deep: '#8F3A05',
      flange: '#F78836',
      flangeDark: '#BD520E',
    },
    black: {
      name: '黑',
      main: '#353742',
      light: '#5A5E70',
      dark: '#20222A',
      deep: '#121318',
      flange: '#3F424F',
      flangeDark: '#1E2028',
    },
    white: {
      name: '白',
      main: '#ECEEF5',
      light: '#FFFFFF',
      dark: '#C2C7D6',
      deep: '#989FB3',
      flange: '#F5F7FC',
      flangeDark: '#B8BECE',
    },
    purple: {
      name: '紫',
      main: '#955AE8',
      light: '#BD8FFF',
      dark: '#6934B8',
      deep: '#4A1F8A',
      flange: '#A169F0',
      flangeDark: '#6632B3',
    },
    blue: {
      name: '蓝',
      main: '#2C67E8',
      light: '#6495FF',
      dark: '#1844B0',
      deep: '#0E2C7A',
      flange: '#3C75F0',
      flangeDark: '#1B46AD',
    },
    grey: {
      name: '灰',
      main: '#8E96A8',
      light: '#B5BDCE',
      dark: '#666E80',
      deep: '#474D5C',
      flange: '#9AA2B5',
      flangeDark: '#636B7D',
    },
    pink: {
      name: '粉',
      main: '#F56FA6',
      light: '#FFA0C7',
      dark: '#C44378',
      deep: '#8F2852',
      flange: '#FA7EB0',
      flangeDark: '#BD3F73',
    },
  };

  const CHAR_TO_COLOR = {
    R: 'red',
    C: 'cyan',
    Y: 'yellow',
    G: 'green',
    A: 'peach', // Apricot / Peach tan
    O: 'orange',
    K: 'black',
    W: 'white',
    P: 'purple',
    B: 'blue',
    E: 'grey',  // Slate grEy
    I: 'pink',  // pInk
  };

  const COLOR_TO_CHAR = {};
  for (const [k, v] of Object.entries(CHAR_TO_COLOR)) {
    COLOR_TO_CHAR[v] = k;
  }

  global.YarnPalette = { PALETTE, CHAR_TO_COLOR, COLOR_TO_CHAR };
})(typeof window !== 'undefined' ? window : globalThis);
