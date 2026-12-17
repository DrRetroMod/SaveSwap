// Every console by company, for the Formats tab and the README. One app entry can cover several consoles; `only` then says which of its formats each one uses.
// Where a format is not known to work for one of them, it is left out of that console’s row.
const c = (id, name, only) => ({ id, name, only });
export const formatsOf = (entry, sys) => sys.formats.filter((f) => !entry.only || entry.only.includes(f.id));
export const CONSOLES = [
  c('3do', '3DO Interactive Multiplayer'),
  c('a26', 'Atari 2600'), c('a78', 'Atari 7800'), c('jag', 'Atari Jaguar', ['eep', 'srm']), c('jag', 'Atari Jaguar CD', ['cdsrm', 'mt']), c('lynx', 'Atari Lynx'),
  c('ws', 'Bandai WonderSwan'), c('ws', 'Bandai WonderSwan Color / SwanCrystal'), c('ws', 'Benesse Pocket Challenge V2', ['raw', 'mister']), c('pcw', 'Benesse Pocket Challenge W'),
  c('loopy', 'Casio Loopy'), c('acan', 'Funtech Super A’Can'), c('leap', 'LeapFrog Leapster'),
  c('xbox', 'Microsoft Xbox'), c('x360', 'Microsoft Xbox 360'), c('msx', 'MSX computers with PAC / FM-PAC'),
  c('pce', 'NEC PC Engine / TurboGrafx-16', ['raw', 'wii']), c('pce', 'NEC PC Engine CD / TurboGrafx-CD'), c('pcfx', 'NEC PC-FX'),
  c('3ds', 'Nintendo 3DS / 2DS'), c('n64', 'Nintendo 64'), c('nds', 'Nintendo DS'), c('nes', 'Nintendo Entertainment System (NES) / Famicom'), c('fds', 'Nintendo Famicom Disk System'),
  c('gb', 'Nintendo Game Boy'), c('gba', 'Nintendo Game Boy Advance'), c('gb', 'Nintendo Game Boy Color'), c('gc', 'Nintendo GameCube'), c('pm', 'Nintendo Pokémon mini'),
  c('snes', 'Nintendo Super NES (SNES) / Super Famicom'), c('switch', 'Nintendo Switch'), c('vb', 'Nintendo Virtual Boy'), c('wii', 'Nintendo Wii'), c('wiiu', 'Nintendo Wii U'),
  c('md', 'Sega 32X', ['raw', 'mister', 'compact']), c('scd', 'Sega CD / Mega-CD'), c('dc', 'Sega Dreamcast'), c('sms', 'Sega Game Gear', ['raw', 'mister', 'smsadvance', 'retron5']), c('md', 'Sega Genesis / Mega Drive'),
  c('sms', 'Sega Master System'), c('saturn', 'Sega Saturn'),
  c('neogeo', 'SNK Neo Geo AES', ['mister', 'mcr', 'fc']), c('neogeo', 'SNK Neo Geo CD', ['mister', 'cd']), c('neogeo', 'SNK Neo Geo MVS', ['nv', 'nvswap', 'mister', 'srm', 'mcr', 'fs', 'fc']),
  c('ngp', 'SNK Neo Geo Pocket'), c('ngp', 'SNK Neo Geo Pocket Color'),
  c('ps1', 'Sony PlayStation'), c('ps2', 'Sony PlayStation 2'), c('ps3', 'Sony PlayStation 3'), c('ps4', 'Sony PlayStation 4'), c('psp', 'Sony PlayStation Portable (PSP)'), c('vita', 'Sony PlayStation Vita'),
].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
