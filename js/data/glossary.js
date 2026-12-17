// Built-in corrections for dictation: [correct term, what Whisper writes instead...].
// Space matches a space or a hyphen; case and ё/е do not matter; Russian case endings are accepted.
// Users add their own pairs in Settings -> Dictionary.
// Words that come out differently every time: [correct term, regular expression].
export const PATTERNS = [
  ['oily water separator', 'ойл\\p{L}*(?:[\\s-]+\\p{L}{1,7}){0,2}[\\s-]*\\p{L}*сеп\\p{L}*'],
  ['fire damper', 'фа[йе]\\p{L}{0,3}[\\s-]*д[аеэ]мпер\\p{L}{0,3}'],
  ['fire extinguisher', 'фа[йе]\\p{L}{0,2}[\\s-]+[эе]кс?т\\p{L}*[шж]\\p{L}*'],
];

export const GLOSSARY = [
  // seen in real tests
  ['lifeboat davit', 'lifeboat david', 'лайфбот давид', 'лайфбот дэвид'],
  ['изношен', 'is notion'],
  ['fire damper', 'fire dumper', 'файр дампер', 'файер дампер', 'фаер дампер', 'файр демпер', 'файер демпер', 'фаер демпер', 'файрдампер', 'файрдемпер', 'файердемпер', 'фаердемпер', 'файордампер'],
  ['oily water separator', 'oil and water separator', 'ойли вотер сепаратор', 'ойл вотер сепаратор', 'ойлевоторсеплэйтер', 'ойл и водерсеплэйтер', 'ойли ватер сепарейтер', 'ойли вотер сепарейтор'],
  ['EEBD', 'EABD', 'E-BD', 'И Эбиди', 'ии би ди', 'и и би ди'],
  ['pilot ladder', 'пайлот ладдер', 'пайлот леддер', 'пайлот ледер', 'пилот ладдер', 'пилот леддер'],
  ['fire extinguisher', 'файр экстингвишер', 'файер экстингвишер', 'фаер экстингвишер', 'файр экстингуишер'],
  ['corroded', 'кау родит', 'коротед', 'корродед'],
  // likely spellings
  ['lifeboat', 'life boat', 'лайфбот', 'лайф бот'],
  ['liferaft', 'life raft', 'лайфрафт', 'лайф рафт'],
  ['davit', 'дэвит'],
  ['SCBA', 'эс си би эй'],
  ['EPIRB', 'и пирб', 'эпирб', 'ипирб'],
  ['SART', 'сарт'],
  ['ECDIS', 'экдис', 'эгдис', 'ECDI'],
  ['GMDSS', 'джи эм ди эс эс'],
  ['SOPEP', 'сопеп'],
  ['MARPOL', 'марпол'],
  ['SOLAS', 'солас'],
  ['muster list', 'мастер лист', 'мустер лист', 'master list'],
  ['hatch cover', 'хатч кавер', 'хэтч кавер', 'хеч кавер'],
  ['mooring winch', 'муринг винч', 'моринг винч'],
  ['emergency generator', 'эмердженси генератор', 'имердженси генератор'],
  ['emergency fire pump', 'эмердженси файр памп', 'эмердженси файер памп'],
  ['fire pump', 'файр памп', 'файер памп', 'фаер памп'],
  ['fire hose', 'файр хоуз', 'файер хоуз', 'фаер хоуз'],
  ['fire hydrant', 'файр гидрант', 'файер гидрант', 'фаер гидрант'],
  ['fire door', 'файр дор', 'файер дор', 'фаер дор'],
  ['quick closing valve', 'квик клозинг вэлв', 'квик клоузинг вэлв', 'квик клозинг валв'],
  ['sounding pipe', 'саундинг пайп'],
  ['air vent', 'эйр вент'],
  ['bilge', 'билдж'],
  ['bilge alarm', 'билдж аларм'],
  ['ballast tank', 'балласт танк'],
  ['gangway', 'гэнгвей', 'гангвей', 'гэнгвэй'],
  ['manhole', 'мэнхол', 'манхол'],
  ['steering gear', 'стиринг гир', 'стиринг гиар'],
  ['limit switch', 'лимит свитч', 'лимит свич'],
  ['save-all', 'сейв олл', 'сэйв олл'],
  ['lifebuoy', 'life buoy', 'лайфбуй', 'лайф буй'],
  ['immersion suit', 'иммершн сьют', 'иммершен сьют'],
];
