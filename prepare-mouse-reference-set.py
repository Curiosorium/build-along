from pathlib import Path
from PIL import Image, ImageOps, ImageDraw, ImageFont
import json
import hashlib
import zipfile
import html

root = Path(__file__).resolve().parent / '参考图片' / 'Logitech_PRO系列'
sources = json.loads((root / '图片来源.json').read_text(encoding='utf-8'))
images_dir = root / '上传这6张'
images_dir.mkdir(exist_ok=True)
thumbs = []
for item in sources:
    original = root / '原始图片' / item['filename']
    with Image.open(original) as raw:
        rgba = raw.convert('RGBA')
        item['originalSize'] = list(rgba.size)
        if rgba.getextrema()[3][0] < 255:
            box = rgba.getchannel('A').getbbox()
            if box:
                rgba = rgba.crop(box)
        rgba.thumbnail((1300, 1000), Image.Resampling.LANCZOS)
        image = Image.new('RGB', (1600, 1200), 'white')
        image.paste(rgba, ((1600-rgba.width)//2, (1200-rgba.height)//2), rgba)
        filename = item['filename'].replace('.png', '.jpg')
        target = images_dir / filename
        image.save(target, quality=94, optimize=True)
        item['uploadFile'] = filename
        item['sha256'] = hashlib.sha256(target.read_bytes()).hexdigest()
        thumb = ImageOps.contain(image, (500, 360))
        thumbs.append((thumb, item))

font = ImageFont.truetype('C:/Windows/Fonts/arial.ttf', 20)
sheet = Image.new('RGB', (1500, 860), '#eef1f5')
draw = ImageDraw.Draw(sheet)
for index, (thumb, item) in enumerate(thumbs):
    col = (index//2)
    row = index % 2
    x, y = col*500, row*430
    sheet.paste(thumb, (x+(500-thumb.width)//2, y))
    draw.text((x+20,y+365), str(item['number'])+'. '+item['product'], fill='#283a46', font=font)
    draw.text((x+20,y+395), 'Top view' if row == 0 else 'Right side view', fill='#687c87', font=font)
sheet.save(root / '六图总览.jpg', quality=94)

prompt = '''请把这6张图视为同一产品系列的设计参考集。每两张对应一款鼠标，分别展示俯视和右侧视；同一产品的两个视角不能算成两个独立设计样本。请归纳三款产品共同的外壳轮廓、背部拱起、左右主按键、滚轮和分缝关系，并指出它们在比例、侧面曲线和对称性上的差异。忽略品牌标识和配色细节。请区分图片能直接观察到的特征与推断，不猜测精确尺寸、内部结构或制造方法。'''
readme = '鼠标参考集｜Logitech PRO X SUPERLIGHT 系列\n\n共6张图，3款产品，每款2个对应视角。\n产品：PRO X SUPERLIGHT 2 SE、PRO X SUPERLIGHT 2 DEX、PRO X SUPERLIGHT 2c。\n统一选用官方浅色版本，统一白底1600×1200 JPG。\n处理仅限等比例缩放、透明画布裁边和白底排版，没有生成、改画或变形产品。\n\n在软件中打开“上传这6张”，一次选中里面的6张JPG。不要把“六图总览.jpg”同时上传，以免重复计算样本。\n\n注意：这是3个产品设计、各自2个视角，不是6个独立设计样本。不同视角只用于补充观察。2 DEX为非对称外壳变化，2c为紧凑型变化，适合检验模型能否同时发现共同性和差异。\n\n建议关注点：\n'+prompt+'\n\n图片来自Logitech G官方产品页。素材版权归原权利人；来源逐张记录在图片来源.json和下方。\n\n'
for item in sources:
    readme += str(item['number'])+'. '+item['product']+' / '+item['view']+'\n产品页：'+item['page']+'\n图片：'+item['originalImageUrl']+'\n\n'
(root / '使用说明与来源.txt').write_text(readme, encoding='utf-8-sig')
(root / '建议输入的关注点.txt').write_text(prompt, encoding='utf-8-sig')
(root / '图片来源.json').write_text(json.dumps(sources,ensure_ascii=False,indent=2),encoding='utf-8')
cards = ''.join('<figure><img src="上传这6张/'+html.escape(item['uploadFile'])+'"><figcaption>'+str(item['number'])+'. '+html.escape(item['product'])+' · '+item['view']+'</figcaption></figure>' for item in sources)
(root / '参考图一览.html').write_text('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>鼠标系列参考图</title><style>body{font:16px/1.7 system-ui;background:#f0f3f6;color:#283a46;margin:30px}main{display:grid;grid-template-columns:repeat(3,minmax(200px,1fr));gap:18px}figure{margin:0;background:white;padding:14px;border-radius:10px}img{width:100%}figcaption{font-size:13px}p{max-width:1000px}</style><h1>Logitech PRO X SUPERLIGHT 系列 · 6张参考图</h1><p>3款产品，每款俯视和右侧视各1张。官方产品图经等比例缩放和白底整理，供共同特征归纳测试。上传时只选择“上传这6张”里的图片。</p><main>'+cards+'</main></html>',encoding='utf-8')
archive = root.parent / '鼠标参考图_Logitech_PRO系列_6张.zip'
with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as out:
    for file in [*images_dir.glob('*.jpg'),root/'使用说明与来源.txt',root/'建议输入的关注点.txt',root/'图片来源.json',root/'六图总览.jpg',root/'参考图一览.html']:
        out.write(file, Path(root.name) / file.relative_to(root))
with zipfile.ZipFile(archive) as out:
    assert out.testzip() is None
assert len(list(images_dir.glob('*.jpg'))) == 6
print('Verified 6 JPG images (1600 x 1200), contact sheet and ZIP:', archive)
