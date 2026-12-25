import { q, one, tx, J, rawSetting, setSetting } from './db.js';
import { config } from './config.js';

const SUBJECTS = [
  ['matematika', 'Matematika', '√x'], ['fizika', 'Fizika', 'λ'], ['kimyo', 'Kimyo', 'Fe'], ['biologiya', 'Biologiya', 'DNK'],
  ['tarix', 'Tarix', 'XIV'], ['huquq', 'Huquq', '§'], ['ona-tili', 'Ona tili', "O'"], ['rus-tili', 'Rus tili', 'Ы'], ['ingliz-tili', 'Ingliz tili', 'Th']
];
// [savol, variantlar, to'g'ri o'rni, tahlil]
const DEMO = {
  matematika: ['Tenglama va ildizlar', [
    ['$3x - 5 = 10$ tenglamani yeching.', ['3', '5', '15', '4'], 1, '$3x = 10 + 5 = 15$, demak $x = \\frac{15}{3} = 5$.'],
    ['Hisoblang: $\\sqrt{144} + 2^3$', ['20', '18', '14', '26'], 0, '$\\sqrt{144} = 12$ va $2^3 = 8$. Yig\'indi: $12 + 8 = 20$.'],
    ['$(a + b)^2$ ifodaning yoyilmasi qaysi?', ['$a^2 + b^2$', '$a^2 + 2ab + b^2$', '$2a + 2b$', '$a^2 - b^2$'], 1, 'Yig\'indining kvadrati: $(a+b)(a+b) = a^2 + ab + ab + b^2 = a^2 + 2ab + b^2$.'],
    ['Hisoblang: $\\frac{3}{4} + \\frac{1}{6}$', ['$\\frac{4}{10}$', '$\\frac{11}{12}$', '$\\frac{5}{6}$', '$\\frac{7}{12}$'], 1, 'Umumiy maxraj 12: $\\frac{9}{12} + \\frac{2}{12} = \\frac{11}{12}$.'],
    ['Tomonlari 5 sm va 8 sm bo\'lgan to\'g\'ri to\'rtburchakning yuzi necha $sm^2$?', ['26', '13', '45', '40'], 3, '$S = a \\cdot b = 5 \\cdot 8 = 40$ $sm^2$.']]],
  fizika: ['Mexanika asoslari', [
    ['Massasi 2 kg jismga 10 N kuch ta\'sir qilsa, tezlanishi necha $m/s^2$?', ['5', '20', '12', '0,2'], 0, 'Nyutonning 2-qonuni: $a = \\frac{F}{m} = \\frac{10}{2} = 5$ $m/s^2$.'],
    ['Avtomobil 2 soatda 144 km yurdi. O\'rtacha tezligi necha m/s?', ['72', '20', '40', '144'], 1, '$v = \\frac{144}{2} = 72$ km/soat. $72 : 3{,}6 = 20$ m/s.'],
    ['Kinetik energiya formulasi qaysi?', ['$mgh$', '$\\frac{mv^2}{2}$', '$mv$', '$\\frac{kx^2}{2}$'], 1, '$E_k = \\frac{mv^2}{2}$. $mgh$ potensial energiya, $mv$ impuls.'],
    ['Kuch birligi qaysi?', ['Joul', 'Vatt', 'Nyuton', 'Paskal'], 2, 'Kuch nyutonda (N) o\'lchanadi: $1\\,N = 1\\,kg \\cdot m/s^2$.'],
    ['Om qonuniga ko\'ra $U = 12$ V, $R = 4\\ \\Omega$ bo\'lsa, tok kuchi nechaga teng?', ['48 A', '3 A', '16 A', '8 A'], 1, '$I = \\frac{U}{R} = \\frac{12}{4} = 3$ A.']]],
  kimyo: ['Kimyo asoslari', [
    ['Suvning kimyoviy formulasi qaysi?', ['$CO_2$', '$H_2O$', '$O_2$', '$NaCl$'], 1, 'Suv molekulasida 2 ta vodorod va 1 ta kislorod atomi bor.'],
    ['Na qaysi elementning belgisi?', ['Azot', 'Neon', 'Natriy', 'Nikel'], 2, 'Na belgisi lotincha Natrium so\'zidan olingan.'],
    ['$H_2SO_4$ ning molyar massasi necha g/mol?', ['98', '96', '49', '64'], 0, '$2 \\cdot 1 + 32 + 4 \\cdot 16 = 98$ g/mol.'],
    ['pH = 7 bo\'lgan muhit qanday?', ['Kislotali', 'Ishqoriy', 'Neytral', 'Aniqlab bo\'lmaydi'], 2, 'pH 7 dan kichik bo\'lsa kislotali, katta bo\'lsa ishqoriy, 7 bo\'lsa neytral.'],
    ['Tenglamani tenglang: $2H_2 + O_2 \\rightarrow ?$', ['$H_2O$', '$2H_2O$', '$H_2O_2$', '$2H_2O_2$'], 1, 'Chapda 4 ta H va 2 ta O bor, shuning uchun o\'ngda $2H_2O$.']]],
  biologiya: ['Hujayra va inson tanasi', [
    ['ATF asosan qaysi organoidda sintezlanadi?', ['Yadro', 'Mitoxondriya', 'Ribosoma', 'Vakuola'], 1, 'Mitoxondriya hujayraning energiya markazi, ATF shu yerda hosil bo\'ladi.'],
    ['Fotosintez qaysi organoidda boradi?', ['Xloroplast', 'Mitoxondriya', 'Lizosoma', 'Yadro'], 0, 'Yorug\'likni yutadigan xlorofill xloroplastda joylashgan.'],
    ['Odam yuragi necha kamerali?', ['2', '3', '5', '4'], 3, 'Yurak ikki bo\'lmacha va ikki qorinchadan iborat.'],
    ['Kislorodni qonda qaysi hujayralar tashiydi?', ['Leykotsitlar', 'Trombotsitlar', 'Eritrotsitlar', 'Limfotsitlar'], 2, 'Eritrotsitdagi gemoglobin kislorodni biriktirib oladi.'],
    ['Oqsil sintezi qaysi organoidda boradi?', ['Ribosoma', 'Golji apparati', 'Sentriola', 'Lizosoma'], 0, 'Ribosoma aminokislotalardan oqsil yig\'adi.']]],
  tarix: ["O'zbekiston tarixi", [
    ['Amir Temur qaysi yilda tug\'ilgan?', ['1405', '1370', '1336', '1347'], 2, 'Amir Temur 1336-yil 9-aprelda Kesh yaqinidagi Xo\'jailg\'or qishlog\'ida tug\'ilgan.'],
    ['Amir Temur davlatining poytaxti qaysi shahar edi?', ['Buxoro', 'Samarqand', 'Xiva', 'Toshkent'], 1, '1370-yildan poytaxt Samarqand bo\'lgan.'],
    ['«Boburnoma» muallifi kim?', ['Alisher Navoiy', "Mirzo Ulug'bek", 'Amir Temur', 'Zahiriddin Muhammad Bobur'], 3, 'Asarda Bobur o\'z hayoti va davri voqealarini yozgan.'],
    ["Ulug'bek rasadxonasi qaysi shaharda?", ['Samarqand', 'Buxoro', 'Termiz', 'Qarshi'], 0, 'Rasadxona XV asrning 20-yillarida Samarqandda qurilgan.'],
    ["O'zbekiston mustaqilligi qachon e'lon qilingan?", ['1991-yil 31-avgust', '1990-yil 20-iyun', '1992-yil 8-dekabr', '1991-yil 29-dekabr'], 0, '1991-yil 31-avgustda mustaqillik e\'lon qilindi, 1-sentabr Mustaqillik kuni.']]],
  huquq: ['Huquq asoslari', [
    ['O\'zbekiston Konstitutsiyasi qachon qabul qilingan?', ['1991-yil 31-avgust', '1992-yil 8-dekabr', '1993-yil 8-dekabr', '1990-yil 24-mart'], 1, 'Konstitutsiya 1992-yil 8-dekabrda qabul qilingan.'],
    ['Qonun chiqaruvchi oliy organ qaysi?', ['Oliy Majlis', 'Vazirlar Mahkamasi', 'Bosh prokuratura', 'Oliy sud'], 0, 'Oliy Majlis Qonunchilik palatasi va Senatdan iborat.'],
    ['Saylash huquqi necha yoshdan boshlanadi?', ['16', '21', '18', '25'], 2, '18 yoshga to\'lgan fuqarolar saylash huquqiga ega.'],
    ['Fuqaroning huquq layoqati qachon vujudga keladi?', ["Tug'ilganda", '14 yoshda', '18 yoshda', 'Pasport olganda'], 0, 'Huquq layoqati tug\'ilish bilan paydo bo\'ladi. Muomala layoqati esa 18 yoshda to\'liq yuzaga keladi.']]],
  'ona-tili': ["So'z turkumlari", [
    ["Qaysi so'z sifat?", ['Yugurmoq', 'Daraxt', 'Chiroyli', 'Tez-tez'], 2, 'Chiroyli so\'zi belgini bildiradi va «qanday?» so\'rog\'iga javob beradi.'],
    ["«Kitoblarimizdan» so'zida nechta qo'shimcha bor?", ['2', '3', '4', '1'], 1, 'Kitob-lar-imiz-dan: ko\'plik, egalik va kelishik qo\'shimchalari.'],
    ["«Katta» so'zining ma'nodoshi qaysi?", ['Kichik', 'Ulkan', 'Past', 'Yangi'], 1, 'Katta va ulkan so\'zlari bir xil ma\'noni bildiradi.'],
    ["Qaysi so'z ravish?", ['Tez', 'Daftar', 'Oltinchi', 'Men'], 0, 'Tez so\'zi harakat belgisini bildiradi: tez yurdi.']]],
  'rus-tili': ['Основы грамматики', [
    ['Какое слово является глаголом?', ['Книга', 'Читать', 'Красивый', 'Быстро'], 1, 'Глагол отвечает на вопрос «что делать?»: читать.'],
    ['Вставьте букву: м_локо', ['а', 'о', 'у', 'и'], 1, 'Правильно: молоко. Это словарное слово.'],
    ['Определите род слова «окно».', ['Мужской', 'Женский', 'Средний', 'Общий'], 2, 'Слова на -о, -е обычно среднего рода: оно, окно.'],
    ['Антоним слова «горячий»:', ['Тёплый', 'Холодный', 'Жаркий', 'Сильный'], 1, 'Антонимы противоположны по смыслу: горячий, холодный.']]],
  'ingliz-tili': ['English basics', [
    ['She ___ to school every day.', ['go', 'goes', 'going', 'gone'], 1, 'Present Simple: he, she, it bilan fe\'lga -s yoki -es qo\'shiladi.'],
    ['What is the past form of "write"?', ['writed', 'written', 'wrote', 'writes'], 2, 'write, wrote, written. Past Simple shakli wrote.'],
    ['Choose the correct article: "___ apple"', ['a', 'an', 'the', 'artiklsiz'], 1, 'Unli tovush bilan boshlangan so\'z oldidan an ishlatiladi.'],
    ['The opposite of "big" is:', ['small', 'tall', 'long', 'wide'], 0, 'big katta, small kichik degani.']]]
};

export async function seed() {
  let i = 0;
  for (const [slug, name, glyph] of SUBJECTS) await q('INSERT INTO subjects(slug,name,glyph,sort) VALUES($1,$2,$3,$4) ON CONFLICT(slug) DO NOTHING', [slug, name, glyph, ++i]);
  if (!config.seedDemo || await rawSetting('_seeded')) return;
  const owner = await one("SELECT id FROM users WHERE role='owner'");
  if (!owner) return;
  await tx(async (run, first) => {
    for (const [slug, [title, list]] of Object.entries(DEMO)) {
      const s = await first('SELECT id FROM subjects WHERE slug=$1', [slug]);
      const t = await first(`INSERT INTO tests(subject_id,author_id,title,note,level,time_limit,feedback,status) VALUES($1,$2,$3,$4,'easy',10,'each','published') RETURNING id`,
        [s.id, owner.id, title, "Tanishuv uchun namuna test. Har savoldan keyin tahlil ko'rsatiladi."]);
      let pos = 0;
      for (const [text, options, correct, explanation] of list) await run('INSERT INTO questions(test_id,pos,text,options,correct,explanation) VALUES($1,$2,$3,$4,$5,$6)', [t.id, ++pos, text, J(options), correct, explanation]);
    }
  });
  await setSetting('_seeded', true);
}
