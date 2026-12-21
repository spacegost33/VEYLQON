// Semantic colors: cyan for interaction, green for verified success/streaks.
const themes={
  dark:{bg:'#000000',card:'#0B191D',nav:'#0B2025',line:'#31545B',text:'#F5F7FC',muted:'#A9BCC8',cyan:'#00F5FF',green:'#ADFF00',track:'#273442',errorBg:'#452532',errorText:'#FFB6B6'},
  light:{bg:'#F5F9FF',card:'#E6EEF5',nav:'#FFFFFF',line:'#CCDCE6',text:'#0E1F26',muted:'#45616E',cyan:'#008FAF',green:'#008F59',track:'#CCDCE6',errorBg:'#FFE7E8',errorText:'#A8243A'}
};
export function resolveMode(preference,system){return preference==='Light'?'light':preference==='Dark'?'dark':system==='light'?'light':'dark'}
export function palette(mode){const t=themes[mode==='light'?'light':'dark'];return {...t,lime:t.cyan,blue:t.cyan}}
