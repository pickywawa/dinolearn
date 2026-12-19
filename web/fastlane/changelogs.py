"""
Notes de version Google Play (« Nouveautés »), une par langue de fiche, ≤ 500 caractères.
`python3 fastlane/changelogs.py` écrit fastlane/metadata/android/<langue>/changelogs/<versionCode>.txt
pour la version de web/package.json (0.26.0 → 2600). À compléter à chaque version.
"""
import json
import os
from listings import LOCALES, NO_VOICE

HERE = os.path.dirname(os.path.abspath(__file__))
VERSION = json.load(open(os.path.join(HERE, '..', 'package.json')))['version']

# Pour chaque langue : les nouveautés, puis la ligne du micro (seulement là où il y a des jeux à voix haute).
NOTES = {
  '0.30.0': {
    'fr': (['Panier de fruits en 3D : les fruits y tombent, puis le dino les avale à la file', 'Habits et accessoires du dino refaits en 3D, mieux ajustés', 'Les images apparaissent quand le dino en parle ; réponse plus courte quand on trouve du premier coup', "Espace parents : un calcul d'adulte avant d'ouvrir la page d'avis"], ''),
    'en': (['3D fruit basket: the fruit drops in, then the dino swallows it one after another', "The dino's clothes and accessories redrawn in 3D, with a better fit", 'Pictures appear as the dino mentions them; a shorter reply when you get it right first time', "Parents' area: a grown-up question before opening the rating page"], ''),
    'es': (['Cesta de frutas en 3D: la fruta cae y el dino se la traga una tras otra', 'Ropa y accesorios del dino rehechos en 3D, mejor ajustados', 'Las imágenes aparecen cuando el dino las nombra; respuesta más corta si aciertas a la primera', 'Zona para padres: una pregunta para adultos antes de abrir la página de opiniones'], ''),
    'it': (["Cesto di frutta in 3D: la frutta cade dentro e il dino la ingoia una dopo l'altra", 'Vestiti e accessori del dino rifatti in 3D, più aderenti', 'Le immagini appaiono quando il dino le nomina; risposta più breve se indovini al primo colpo', 'Area genitori: una domanda per adulti prima di aprire la pagina delle recensioni'], ''),
    'de': (['Obstkorb in 3D: Das Obst fällt hinein, dann schluckt es der Dino nacheinander', 'Kleidung und Zubehör des Dinos in 3D neu gezeichnet, besser angepasst', 'Bilder erscheinen, wenn der Dino sie nennt; kürzere Antwort, wenn es gleich klappt', 'Elternbereich: eine Erwachsenenfrage vor dem Öffnen der Bewertungsseite'], ''),
    'pt': (['Cesta de frutas em 3D: as frutas caem e o dino as engole uma após a outra', 'Roupas e acessórios do dino refeitos em 3D, com melhor ajuste', 'As imagens aparecem quando o dino as menciona; resposta mais curta quando acerta de primeira', 'Área dos pais: uma pergunta para adultos antes de abrir a página de avaliação'], ''),
    'ru': (['Корзина с фруктами в 3D: фрукты падают в неё, а динозавр глотает их один за другим', 'Одежда и аксессуары динозавра заново нарисованы в 3D и сидят лучше', 'Картинки появляются, когда динозавр о них говорит; ответ короче, если угадали с первого раза', 'Раздел для родителей: вопрос для взрослых перед открытием страницы отзывов'], ''),
    'zh': (['3D 水果篮：水果落进篮子，小恐龙一个接一个吞下', '小恐龙的衣服和配饰重新用 3D 绘制，更合身', '小恐龙提到图片时图片才出现；一次答对时回答更简短', '家长区：打开评价页面前需回答一道成人问题'], ''),
    'hi': (['3D फलों की टोकरी: फल टोकरी में गिरते हैं और डिनो उन्हें एक-एक करके निगलता है', 'डिनो के कपड़े और सामान 3D में दोबारा बनाए गए, बेहतर फिटिंग', 'डिनो जिस चीज़ का नाम ले, तस्वीर तभी दिखती है; पहली बार सही होने पर छोटा जवाब', 'अभिभावक क्षेत्र: समीक्षा पृष्ठ खोलने से पहले बड़ों के लिए एक सवाल'], ''),
    'ar': (['سلة فواكه ثلاثية الأبعاد: تسقط الفواكه فيها ثم يبتلعها الديناصور واحدة تلو الأخرى', 'ملابس الديناصور وإكسسواراته أُعيد رسمها بالأبعاد الثلاثة وبمقاس أفضل', 'تظهر الصور عندما يذكرها الديناصور؛ ردّ أقصر عند الإجابة الصحيحة من أول مرة', 'ركن الأهل: سؤال للكبار قبل فتح صفحة التقييم'], ''),
    'ur': (['تھری ڈی پھلوں کی ٹوکری: پھل اس میں گرتے ہیں اور ڈینو انہیں ایک کے بعد ایک نگل لیتا ہے', 'ڈینو کے کپڑے اور لوازمات تھری ڈی میں دوبارہ بنائے گئے، بہتر فٹنگ کے ساتھ', 'ڈینو جس چیز کا نام لے اس کی تصویر تبھی آتی ہے؛ پہلی بار درست ہونے پر مختصر جواب', 'والدین کا حصہ: رائے کا صفحہ کھولنے سے پہلے بڑوں کے لیے ایک سوال'], ''),
    'bn': (['থ্রিডি ফলের ঝুড়ি: ফল ঝুড়িতে পড়ে, তারপর ডিনো একে একে গিলে ফেলে', 'ডিনোর পোশাক ও সাজসরঞ্জাম থ্রিডিতে নতুন করে আঁকা, আরও ভালো মাপের', 'ডিনো যার কথা বলে তার ছবি তখনই আসে; প্রথমবার ঠিক হলে ছোট উত্তর', 'অভিভাবক অংশ: রিভিউ পাতা খোলার আগে বড়দের জন্য একটি প্রশ্ন'], ''),
    'id': (['Keranjang buah 3D: buah jatuh ke dalamnya, lalu dino menelannya satu per satu', 'Pakaian dan aksesori dino digambar ulang dalam 3D, lebih pas', 'Gambar muncul saat dino menyebutnya; jawaban lebih singkat jika benar pada percobaan pertama', 'Area orang tua: pertanyaan untuk orang dewasa sebelum membuka halaman ulasan'], ''),
    'vi': (['Giỏ trái cây 3D: trái cây rơi vào giỏ, rồi khủng long nuốt từng quả một', 'Quần áo và phụ kiện của khủng long được vẽ lại bằng 3D, vừa vặn hơn', 'Hình ảnh hiện ra khi khủng long nhắc tới; trả lời ngắn hơn khi đúng ngay lần đầu', 'Khu vực phụ huynh: một câu hỏi cho người lớn trước khi mở trang đánh giá'], ''),
    'tr': (['3B meyve sepeti: meyveler sepete düşer, dino da hepsini art arda yutar', "Dino'nun kıyafetleri ve aksesuarları 3B olarak yeniden çizildi, daha iyi oturuyor", 'Dino söyledikçe resimler belirir; ilk seferde bilince daha kısa yanıt', 'Ebeveyn alanı: yorum sayfası açılmadan önce yetişkin sorusu'], ''),
    'fa': (['سبد میوه سه\u200cبعدی: میوه\u200cها در سبد می\u200cافتند و دایناسور یکی\u200cیکی آن\u200cها را می\u200cبلعد', 'لباس\u200cها و وسایل دایناسور دوباره سه\u200cبعدی طراحی شد و بهتر می\u200cنشیند', 'تصویرها وقتی دایناسور از آن\u200cها می\u200cگوید ظاهر می\u200cشوند؛ پاسخ کوتاه\u200cتر وقتی بار اول درست بگویید', 'بخش والدین: پرسشی برای بزرگسالان پیش از باز شدن صفحه نظر'], ''),
    'pl': (['Kosz z owocami w 3D: owoce wpadają do środka, a dino połyka je jeden po drugim', 'Ubrania i dodatki dino narysowane od nowa w 3D, lepiej dopasowane', 'Obrazki pojawiają się, gdy dino o nich mówi; krótsza odpowiedź, gdy uda się za pierwszym razem', 'Strefa rodzica: pytanie dla dorosłych przed otwarciem strony opinii'], ''),
    'uk': (['Кошик із фруктами в 3D: фрукти падають у нього, а динозавр ковтає їх один за одним', 'Одяг і аксесуари динозавра перемальовано в 3D, вони сидять краще', 'Картинки з’являються, коли динозавр про них говорить; коротша відповідь, коли вгадано з першого разу', 'Розділ для батьків: запитання для дорослих перед сторінкою відгуків'], ''),
    'ne': (['३डी फलफूलको टोकरी: फल टोकरीमा खस्छन् र डिनोले एकपछि अर्को निल्छ', 'डिनोका लुगा र सामान ३डीमा नयाँ बनाइए, राम्रोसँग मिल्ने', 'डिनोले नाम लिँदा तस्बिर देखिन्छ; पहिलो पटकमै सही हुँदा छोटो जवाफ', 'अभिभावक क्षेत्र: समीक्षा पृष्ठ खोल्नुअघि ठूलाका लागि एउटा प्रश्न'], ''),
    'ko': (['3D 과일 바구니: 과일이 바구니에 떨어지면 공룡이 하나씩 삼켜요', '공룡의 옷과 소품을 3D로 다시 그려 더 잘 맞아요', '공룡이 말할 때 그림이 나타나요; 한 번에 맞히면 더 짧게 대답해요', '부모 공간: 리뷰 페이지를 열기 전에 어른용 문제'], ''),
  },
  '0.29.0': {
    'fr': (['Panier de fruits en 3D : les fruits y tombent, puis le dino les avale à la file', 'Habits et accessoires du dino refaits en 3D, mieux ajustés', "Les images apparaissent quand le dino en parle ; réponse plus courte quand on trouve du premier coup"], ''),
    'en': (['3D fruit basket: the fruit drops in, then the dino swallows it one after another', "The dino's clothes and accessories redrawn in 3D, with a better fit", 'Pictures appear as the dino mentions them; a shorter reply when you get it right first time'], ''),
    'es': (['Cesta de frutas en 3D: la fruta cae y el dino se la traga una tras otra', 'Ropa y accesorios del dino rehechos en 3D, mejor ajustados', 'Las imágenes aparecen cuando el dino las nombra; respuesta más corta si aciertas a la primera'], ''),
    'it': (['Cesto di frutta in 3D: la frutta cade dentro e il dino la ingoia una dopo l\'altra', 'Vestiti e accessori del dino rifatti in 3D, più aderenti', 'Le immagini appaiono quando il dino le nomina; risposta più breve se indovini al primo colpo'], ''),
    'de': (['Obstkorb in 3D: Das Obst fällt hinein, dann schluckt es der Dino nacheinander', 'Kleidung und Zubehör des Dinos in 3D neu gezeichnet, besser angepasst', 'Bilder erscheinen, wenn der Dino sie nennt; kürzere Antwort, wenn es gleich klappt'], ''),
    'pt': (['Cesta de frutas em 3D: as frutas caem e o dino as engole uma após a outra', 'Roupas e acessórios do dino refeitos em 3D, com melhor ajuste', 'As imagens aparecem quando o dino as menciona; resposta mais curta quando acerta de primeira'], ''),
    'ru': (['Корзина с фруктами в 3D: фрукты падают в неё, а динозавр глотает их один за другим', 'Одежда и аксессуары динозавра заново нарисованы в 3D и сидят лучше', 'Картинки появляются, когда динозавр о них говорит; ответ короче, если угадали с первого раза'], ''),
    'zh': (['3D 水果篮：水果落进篮子，小恐龙一个接一个吞下', '小恐龙的衣服和配饰重新用 3D 绘制，更合身', '小恐龙提到图片时图片才出现；一次答对时回答更简短'], ''),
    'hi': (['3D फलों की टोकरी: फल टोकरी में गिरते हैं और डिनो उन्हें एक-एक करके निगलता है', 'डिनो के कपड़े और सामान 3D में दोबारा बनाए गए, बेहतर फिटिंग', 'डिनो जिस चीज़ का नाम ले, तस्वीर तभी दिखती है; पहली बार सही होने पर छोटा जवाब'], ''),
    'ar': (['سلة فواكه ثلاثية الأبعاد: تسقط الفواكه فيها ثم يبتلعها الديناصور واحدة تلو الأخرى', 'ملابس الديناصور وإكسسواراته أُعيد رسمها بالأبعاد الثلاثة وبمقاس أفضل', 'تظهر الصور عندما يذكرها الديناصور؛ ردّ أقصر عند الإجابة الصحيحة من أول مرة'], ''),
    'ur': (['تھری ڈی پھلوں کی ٹوکری: پھل اس میں گرتے ہیں اور ڈینو انہیں ایک کے بعد ایک نگل لیتا ہے', 'ڈینو کے کپڑے اور لوازمات تھری ڈی میں دوبارہ بنائے گئے، بہتر فٹنگ کے ساتھ', 'ڈینو جس چیز کا نام لے اس کی تصویر تبھی آتی ہے؛ پہلی بار درست ہونے پر مختصر جواب'], ''),
    'bn': (['থ্রিডি ফলের ঝুড়ি: ফল ঝুড়িতে পড়ে, তারপর ডিনো একে একে গিলে ফেলে', 'ডিনোর পোশাক ও সাজসরঞ্জাম থ্রিডিতে নতুন করে আঁকা, আরও ভালো মাপের', 'ডিনো যার কথা বলে তার ছবি তখনই আসে; প্রথমবার ঠিক হলে ছোট উত্তর'], ''),
    'id': (['Keranjang buah 3D: buah jatuh ke dalamnya, lalu dino menelannya satu per satu', 'Pakaian dan aksesori dino digambar ulang dalam 3D, lebih pas', 'Gambar muncul saat dino menyebutnya; jawaban lebih singkat jika benar pada percobaan pertama'], ''),
    'vi': (['Giỏ trái cây 3D: trái cây rơi vào giỏ, rồi khủng long nuốt từng quả một', 'Quần áo và phụ kiện của khủng long được vẽ lại bằng 3D, vừa vặn hơn', 'Hình ảnh hiện ra khi khủng long nhắc tới; trả lời ngắn hơn khi đúng ngay lần đầu'], ''),
    'tr': (['3B meyve sepeti: meyveler sepete düşer, dino da hepsini art arda yutar', 'Dino\'nun kıyafetleri ve aksesuarları 3B olarak yeniden çizildi, daha iyi oturuyor', 'Dino söyledikçe resimler belirir; ilk seferde bilince daha kısa yanıt'], ''),
    'fa': (['سبد میوه سه‌بعدی: میوه‌ها در سبد می‌افتند و دایناسور یکی‌یکی آن‌ها را می‌بلعد', 'لباس‌ها و وسایل دایناسور دوباره سه‌بعدی طراحی شد و بهتر می‌نشیند', 'تصویرها وقتی دایناسور از آن‌ها می‌گوید ظاهر می‌شوند؛ پاسخ کوتاه‌تر وقتی بار اول درست بگویید'], ''),
    'pl': (['Kosz z owocami w 3D: owoce wpadają do środka, a dino połyka je jeden po drugim', 'Ubrania i dodatki dino narysowane od nowa w 3D, lepiej dopasowane', 'Obrazki pojawiają się, gdy dino o nich mówi; krótsza odpowiedź, gdy uda się za pierwszym razem'], ''),
    'uk': (['Кошик із фруктами в 3D: фрукти падають у нього, а динозавр ковтає їх один за одним', 'Одяг і аксесуари динозавра перемальовано в 3D, вони сидять краще', 'Картинки з’являються, коли динозавр про них говорить; коротша відповідь, коли вгадано з першого разу'], ''),
    'ne': (['३डी फलफूलको टोकरी: फल टोकरीमा खस्छन् र डिनोले एकपछि अर्को निल्छ', 'डिनोका लुगा र सामान ३डीमा नयाँ बनाइए, राम्रोसँग मिल्ने', 'डिनोले नाम लिँदा तस्बिर देखिन्छ; पहिलो पटकमै सही हुँदा छोटो जवाफ'], ''),
    'ko': (['3D 과일 바구니: 과일이 바구니에 떨어지면 공룡이 하나씩 삼켜요', '공룡의 옷과 소품을 3D로 다시 그려 더 잘 맞아요', '공룡이 말할 때 그림이 나타나요; 한 번에 맞히면 더 짧게 대답해요'], ''),
  },
  '0.28.1': {
    'fr': (["L'invitation automatique à donner un avis est supprimée", 'Réglage de la vitesse et des aigus de la voix du dino'], ''),
    'en': (['Removed the automatic review invitation', "New settings for the dino voice's speed and pitch"], ''),
    'es': (['Se elimina la invitación automática a opinar', 'Ajustes de velocidad y tono de la voz del dino'], ''),
    'it': (["Rimosso l'invito automatico a recensire", 'Regolazione di velocità e tono della voce del dino'], ''),
    'de': (['Automatische Bewertungseinladung entfernt', 'Tempo und Tonhöhe der Dino-Stimme einstellbar'], ''),
    'pt': (['Removido o convite automático para avaliar', 'Ajuste de velocidade e tom da voz do dino'], ''),
    'ru': (['Убрано автоматическое приглашение оставить отзыв', 'Настройка скорости и высоты голоса динозавра'], ''),
    'zh': (['移除了自动评价邀请', '可调节小恐龙声音的语速和音调'], ''),
    'hi': (['अपने-आप आने वाला समीक्षा निमंत्रण हटाया गया', 'डिनो की आवाज़ की गति और स्वर की सेटिंग'], ''),
    'ar': (['إزالة دعوة التقييم التلقائية', 'ضبط سرعة وحدّة صوت الديناصور'], ''),
    'ur': (['خودکار رائے کی دعوت ہٹا دی گئی', 'ڈینو کی آواز کی رفتار اور سُر کی ترتیب'], ''),
    'bn': (['স্বয়ংক্রিয় রিভিউ আমন্ত্রণ সরানো হয়েছে', 'ডিনোর কণ্ঠের গতি ও স্বর ঠিক করার সেটিং'], ''),
    'id': (['Ajakan ulasan otomatis dihapus', 'Pengaturan kecepatan dan nada suara dino'], ''),
    'vi': (['Đã bỏ lời mời đánh giá tự động', 'Chỉnh tốc độ và cao độ giọng khủng long'], ''),
    'tr': (['Otomatik yorum daveti kaldırıldı', 'Dino sesinin hızı ve inceliği ayarlanabilir'], ''),
    'fa': (['دعوت خودکار به ثبت نظر حذف شد', 'تنظیم سرعت و زیروبمی صدای دایناسور'], ''),
    'pl': (['Usunięto automatyczne zaproszenie do opinii', 'Ustawienia tempa i wysokości głosu dinozaura'], ''),
    'uk': (['Прибрано автоматичне запрошення залишити відгук', 'Налаштування швидкості та висоти голосу динозавра'], ''),
    'ne': (['स्वचालित समीक्षा निमन्त्रणा हटाइयो', 'डिनोको आवाजको गति र स्वर सेटिङ'], ''),
    'ko': (['자동 리뷰 요청 삭제', '공룡 목소리 속도와 높낮이 설정'], ''),
  },
  '0.27.0': {
    'fr': (['Voix du dino plus forte, surtout sur iPhone', 'Mots mieux prononcés (kiwi, accents circonflexes…)', 'Devinettes à voix haute : un point d\'interrogation remplace l\'image', 'Espace parents : invitation à donner son avis sur le store', 'Petites corrections'], ''),
    'en': (['Louder dino voice, especially on iPhone', 'Parents\' area: an invitation to leave a review on the store', 'Small fixes'], ''),
    'es': (['La voz del dino suena más fuerte, sobre todo en iPhone', 'Espacio para padres: invitación a dejar una opinión en la tienda', 'Pequeñas correcciones'], ''),
    'it': (['Voce del dino più forte, soprattutto su iPhone', 'Area genitori: invito a lasciare una recensione sullo store', 'Piccole correzioni'], ''),
    'de': (['Lautere Dino-Stimme, besonders auf dem iPhone', 'Elternbereich: Einladung, eine Bewertung im Store abzugeben', 'Kleine Korrekturen'], ''),
    'pt': (['Voz do dino mais alta, principalmente no iPhone', 'Área dos pais: convite para deixar uma avaliação na loja', 'Pequenas correções'], ''),
    'ru': (['Голос динозавра стал громче, особенно на iPhone', 'Раздел для родителей: приглашение оставить отзыв в магазине', 'Небольшие исправления'], ''),
    'zh': (['小恐龙的声音更大了，尤其是在 iPhone 上', '家长区：邀请您在应用商店留下评价', '小修复'], ''),
    'hi': (['डिनो की आवाज़ अब तेज़ है, ख़ासकर iPhone पर', 'अभिभावक क्षेत्र: स्टोर पर समीक्षा देने का निमंत्रण', 'छोटे सुधार'], ''),
    'ar': (['صوت الديناصور أعلى، خاصة على iPhone', 'ركن الأهل: دعوة لترك تقييم في المتجر', 'إصلاحات صغيرة'], ''),
    'ur': (['ڈینو کی آواز اب زیادہ بلند ہے، خاص طور پر iPhone پر', 'والدین کا حصہ: اسٹور پر رائے دینے کی دعوت', 'چھوٹی اصلاحات'], ''),
    'bn': (['ডিনোর কণ্ঠ এখন আরও জোরালো, বিশেষ করে iPhone-এ', 'অভিভাবক অংশ: স্টোরে রিভিউ দেওয়ার আমন্ত্রণ', 'ছোটখাটো সংশোধন'], ''),
    'id': (['Suara dino lebih keras, terutama di iPhone', 'Area orang tua: ajakan memberi ulasan di toko', 'Perbaikan kecil'], ''),
    'vi': (['Giọng khủng long to hơn, nhất là trên iPhone', 'Khu vực phụ huynh: lời mời để lại đánh giá trên cửa hàng', 'Sửa lỗi nhỏ'], ''),
    'tr': (['Dino\'nun sesi daha yüksek, özellikle iPhone\'da', 'Ebeveyn alanı: mağazada yorum bırakma daveti', 'Küçük düzeltmeler'], ''),
    'fa': (['صدای دینو بلندتر شد، به‌ویژه روی iPhone', 'بخش والدین: دعوت به ثبت نظر در فروشگاه', 'اصلاحات کوچک'], ''),
    'pl': (['Głośniejszy głos dino, zwłaszcza na iPhonie', 'Strefa rodzica: zaproszenie do wystawienia opinii w sklepie', 'Drobne poprawki'], ''),
    'uk': (['Голос динозавра гучніший, особливо на iPhone', 'Розділ для батьків: запрошення залишити відгук у магазині', 'Дрібні виправлення'], ''),
    'ne': (['डिनोको आवाज चर्को भयो, विशेष गरी iPhone मा', 'अभिभावक क्षेत्र: स्टोरमा समीक्षा दिन निमन्त्रणा', 'साना सुधारहरू'], ''),
    'ko': (['디노 목소리가 더 커졌어요, 특히 iPhone에서', '부모님 공간: 스토어에 후기를 남겨 달라는 초대', '작은 수정'], ''),
  },
  '0.26.1': {
    'fr': (['Sur un téléphone dans une autre langue, le jeu démarre en anglais', 'Petites corrections'], ''),
    'en': (['On a phone set to another language, the game now starts in English', 'Small fixes'], ''),
    'es': (['En un teléfono en otro idioma, el juego empieza en inglés', 'Pequeñas correcciones'], ''),
    'it': (['Su un telefono in un\'altra lingua, il gioco parte in inglese', 'Piccole correzioni'], ''),
    'de': (['Auf einem Handy in einer anderen Sprache startet das Spiel jetzt auf Englisch', 'Kleine Korrekturen'], ''),
    'pt': (['Em um celular em outro idioma, o jogo começa em inglês', 'Pequenas correções'], ''),
    'ru': (['На телефоне с другим языком игра теперь запускается на английском', 'Небольшие исправления'], ''),
    'zh': (['手机使用其他语言时，游戏会以英语启动', '小修复'], ''),
    'hi': (['किसी दूसरी भाषा वाले फ़ोन पर खेल अब अंग्रेज़ी में शुरू होता है', 'छोटे सुधार'], ''),
    'ar': (['على هاتف بلغة أخرى، تبدأ اللعبة الآن بالإنجليزية', 'إصلاحات صغيرة'], ''),
    'ur': (['کسی دوسری زبان والے فون پر کھیل اب انگریزی میں شروع ہوتا ہے', 'چھوٹی اصلاحات'], ''),
    'bn': (['অন্য ভাষার ফোনে খেলাটি এখন ইংরেজিতে শুরু হয়', 'ছোটখাটো সংশোধন'], ''),
    'id': (['Di ponsel berbahasa lain, permainan kini dimulai dalam bahasa Inggris', 'Perbaikan kecil'], ''),
    'vi': (['Trên điện thoại dùng ngôn ngữ khác, trò chơi giờ bắt đầu bằng tiếng Anh', 'Sửa lỗi nhỏ'], ''),
    'tr': (['Başka dildeki bir telefonda oyun artık İngilizce başlıyor', 'Küçük düzeltmeler'], ''),
    'fa': (['در گوشی با زبان دیگر، بازی اکنون به انگلیسی شروع می‌شود', 'اصلاحات کوچک'], ''),
    'pl': (['Na telefonie w innym języku gra uruchamia się teraz po angielsku', 'Drobne poprawki'], ''),
    'uk': (['На телефоні з іншою мовою гра тепер запускається англійською', 'Дрібні виправлення'], ''),
    'ne': (['अर्को भाषाको फोनमा खेल अब अंग्रेजीमा सुरु हुन्छ', 'साना सुधारहरू'], ''),
    'ko': (['다른 언어로 설정된 휴대폰에서는 이제 영어로 시작해요', '작은 수정'], ''),
  },
  '0.26.0': {
    'fr': (['Nouveau jeu : le sudoku des fruits (dès 5 ans)', 'Nouveau jeu : partage le gâteau, pour découvrir la moitié, le tiers et le quart',
            'Missions rangées par matière : anglais, maths, français, logique, le monde', 'Nouvelle icône'],
           'Jeux à voix haute : le micro apparaît quand c\'est à l\'enfant de parler'),
    'en': (['New game: fruit sudoku (from age 5)', 'New game: share the cake, to discover halves, thirds and quarters',
            'Missions sorted by subject: Spanish, maths, English, logic, the world', 'New icon'],
           'Speaking games: the microphone appears when it\'s the child\'s turn to speak'),
    'es': (['Nuevo juego: el sudoku de frutas (desde 5 años)', 'Nuevo juego: reparte el pastel, para descubrir la mitad, el tercio y el cuarto',
            'Misiones ordenadas por materia: inglés, mates, español, lógica, el mundo', 'Nuevo icono'],
           'Juegos en voz alta: el micrófono aparece cuando le toca hablar al niño'),
    'it': (['Nuovo gioco: il sudoku della frutta (dai 5 anni)', 'Nuovo gioco: dividi la torta, per scoprire metà, terzo e quarto',
            'Missioni ordinate per materia: inglese, matematica, italiano, logica, il mondo', 'Nuova icona'],
           'Giochi a voce alta: il microfono appare quando tocca al bambino parlare'),
    'de': (['Neues Spiel: Obst-Sudoku (ab 5 Jahren)', 'Neues Spiel: Teil den Kuchen – Hälfte, Drittel und Viertel entdecken',
            'Missionen nach Fächern sortiert: Englisch, Mathe, Deutsch, Logik, die Welt', 'Neues Symbol'],
           'Sprechspiele: Das Mikrofon erscheint, wenn das Kind sprechen darf'),
    'pt': (['Novo jogo: sudoku de frutas (a partir de 5 anos)', 'Novo jogo: divida o bolo, para descobrir metade, terço e quarto',
            'Missões organizadas por matéria: inglês, matemática, português, lógica, o mundo', 'Novo ícone'],
           'Jogos em voz alta: o microfone aparece quando é a vez da criança falar'),
    'ru': (['Новая игра: фруктовое судоку (с 5 лет)', 'Новая игра: подели торт — половина, треть и четверть',
            'Задания по предметам: английский, математика, русский, логика, мир вокруг', 'Новая иконка'],
           'Игры вслух: микрофон появляется, когда ребёнку пора говорить'),
    'zh': (['新游戏：水果数独（5岁起）', '新游戏：分蛋糕，认识二分之一、三分之一和四分之一', '任务按科目分类：英语、数学、中文、逻辑、认识世界', '全新图标'],
           '开口说的游戏：轮到孩子说话时，麦克风才会出现'),
    'hi': (['नया खेल: फलों का सुडोकू (5 साल से)', 'नया खेल: केक बाँटो — आधा, तिहाई और चौथाई सीखो', 'मिशन विषय के हिसाब से: अंग्रेज़ी, गणित, हिंदी, तर्क, दुनिया', 'नया आइकन'],
           'बोलकर खेलने वाले खेल: बच्चे की बारी आने पर माइक दिखता है'),
    'ar': (['لعبة جديدة: سودوكو الفواكه (من 5 سنوات)', 'لعبة جديدة: قسّم الكعكة لاكتشاف النصف والثلث والربع', 'المهام مرتبة حسب المادة: الإنجليزية، الرياضيات، العربية، المنطق، العالم', 'أيقونة جديدة'],
           ''),
    'ur': (['نیا کھیل: پھلوں کا سوڈوکو (5 سال سے)', 'نیا کھیل: کیک بانٹو — آدھا، تہائی اور چوتھائی سیکھو', 'مشن مضمون کے حساب سے: انگریزی، ریاضی، اردو، منطق، دنیا', 'نیا آئیکن'],
           ''),
    'bn': (['নতুন খেলা: ফলের সুডোকু (৫ বছর থেকে)', 'নতুন খেলা: কেক ভাগ করো — অর্ধেক, এক-তৃতীয়াংশ আর এক-চতুর্থাংশ', 'বিষয় অনুযায়ী মিশন: ইংরেজি, গণিত, বাংলা, যুক্তি, পৃথিবী', 'নতুন আইকন'],
           ''),
    'id': (['Permainan baru: sudoku buah (mulai 5 tahun)', 'Permainan baru: bagi kuenya, untuk mengenal setengah, sepertiga, dan seperempat',
            'Misi diurutkan per pelajaran: bahasa Inggris, matematika, bahasa Indonesia, logika, dunia', 'Ikon baru'],
           ''),
    'vi': (['Trò chơi mới: sudoku trái cây (từ 5 tuổi)', 'Trò chơi mới: chia bánh, để học một nửa, một phần ba và một phần tư',
            'Nhiệm vụ xếp theo môn: tiếng Anh, toán, tiếng Việt, tư duy, thế giới', 'Biểu tượng mới'],
           'Trò chơi nói to: micro chỉ hiện ra khi đến lượt bé nói'),
    'tr': (['Yeni oyun: meyve sudokusu (5 yaştan itibaren)', 'Yeni oyun: pastayı paylaş — yarım, üçte bir ve çeyrek',
            'Görevler derse göre sıralandı: İngilizce, matematik, Türkçe, mantık, dünya', 'Yeni simge'],
           'Sesli oyunlar: mikrofon, konuşma sırası çocuğa gelince görünür'),
    'fa': (['بازی جدید: سودوکوی میوه (از ۵ سالگی)', 'بازی جدید: کیک را تقسیم کن — نصف، یک‌سوم و یک‌چهارم', 'مأموریت‌ها بر اساس درس: انگلیسی، ریاضی، فارسی، منطق، جهان', 'نماد جدید'],
           'بازی‌های بلندگفتنی: میکروفون وقتی نوبت حرف زدن کودک است پیدا می‌شود'),
    'pl': (['Nowa gra: owocowe sudoku (od 5 lat)', 'Nowa gra: podziel tort — połowa, jedna trzecia i ćwierć',
            'Misje według przedmiotów: angielski, matematyka, polski, logika, świat', 'Nowa ikona'],
           'Gry na głos: mikrofon pojawia się, gdy przychodzi kolej dziecka'),
    'uk': (['Нова гра: фруктове судоку (з 5 років)', 'Нова гра: поділи торт — половина, третина й чверть',
            'Завдання за предметами: англійська, математика, українська, логіка, світ', 'Нова іконка'],
           'Ігри вголос: мікрофон з’являється, коли дитині час говорити'),
    'ne': (['नयाँ खेल: फलफूलको सुडोकु (५ वर्षदेखि)', 'नयाँ खेल: केक बाँड — आधा, एक तिहाइ र एक चौथाइ', 'विषय अनुसार मिसन: अंग्रेजी, गणित, नेपाली, तर्क, संसार', 'नयाँ आइकन'],
           ''),
    'ko': (['새 게임: 과일 스도쿠(5세부터)', '새 게임: 케이크 나누기 — 2분의 1, 3분의 1, 4분의 1', '과목별 미션: 영어, 수학, 한국어, 논리, 세상', '새 아이콘'],
           '말하기 게임: 아이가 말할 차례에만 마이크가 나타나요'),
  },
}


def version_code(version):
    major, minor, patch = (int(x) for x in version.split('.'))
    return major * 10000 + minor * 100 + patch


def main():
    notes = NOTES.get(VERSION)
    if not notes:
        raise SystemExit(f'Pas de notes pour la version {VERSION} dans fastlane/changelogs.py')
    code = version_code(VERSION)
    for lang, locales in LOCALES.items():
        items, mic = notes[lang]
        lines = list(items)
        if mic and lang not in NO_VOICE:
            lines.insert(2, mic)
        text = '\n'.join('• ' + line for line in lines)
        if len(text) > 500:
            raise SystemExit(f'{lang} : {len(text)} > 500 caractères')
        for loc in locales:
            d = os.path.join(HERE, 'metadata', 'android', loc, 'changelogs')
            os.makedirs(d, exist_ok=True)
            with open(os.path.join(d, f'{code}.txt'), 'w', encoding='utf-8') as f:
                f.write(text + '\n')
        print(f'{lang:3} {len(text):3} caractères → {", ".join(locales)}')


if __name__ == '__main__':
    main()
