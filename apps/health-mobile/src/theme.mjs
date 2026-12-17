// Semantic colors: cyan for interaction, green for verified success/streaks.
const themes={
  dark:{bg:'#080F15',card:'#142430',nav:'#0B1721',line:'#29404C',text:'#F5F7FC',muted:'#A9BCC8',cyan:'#00D9FF',green:'#00D46A',track:'#273442',errorBg:'#452532',errorText:'#FFB6B6'},
  light:{bg:'#F5F9FF',card:'#E6EEF5',nav:'#FFFFFF',line:'#CCDCE6',text:'#0E1F26',muted:'#45616E',cyan:'#008FAF',green:'#008F59',track:'#CCDCE6',errorBg:'#FFE7E8',errorText:'#A8243A'}
};
export function resolveMode(preference,system){return preference==='Light'?'light':preference==='Dark'?'dark':system==='light'?'light':'dark'}
export function palette(mode){const t=themes[mode==='light'?'light':'dark'];return {...t,lime:t.cyan,blue:t.cyan}}
