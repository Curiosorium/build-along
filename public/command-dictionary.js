import {conciseTeachingText,initFloatingDictionary} from './glossary.js';
const entry=(id,title,apis,plain,inputs,outputs,note,example,manual='')=>({id,title,apis,plain,inputs,outputs,note,example,manual});
export const COMMANDS=[
  entry('join-breps','接合曲面',['Brep.JoinBreps','JoinBreps'],'把边缘能够对齐的面连接起来，像沿边把几块布缝在一起。','一组Brep，以及接合公差。','接合后的Brep列表，可能仍有多个对象。','接合不等于补洞，也不等于把所有面变成一张面。','joined = G.Brep.JoinBreps(parts, tolerance)','Join'),
  entry('merge-coplanar','合并共面分面',['Brep.MergeCoplanarFaces','MergeAllCoplanarFaces','MergeCoplanarFaces'],'把同一平面上的相邻分面整理成较少的面。','要整理的Brep、公差；不同重载的参数略有不同。','修改后的分面结构及方法返回值。','只处理满足条件的共面分面；不能把折角两侧强行压平。','brep.MergeCoplanarFaces(tolerance)','MergeAllCoplanarFaces'),
  entry('naked-edges','提取裸边',['DuplicateNakedEdgeCurves'],'找出外壳尚未和另一张面连接的边，复制成曲线。','当前Brep，以及是否包含外侧、内侧裸边的选项。','裸边曲线列表；原模型不因此被补齐。','这是边界分析，不是新增面或封口。','edges = shell.DuplicateNakedEdgeCurves(True, True)','DupBorder'),
  entry('join-curves','拼接边界曲线',['Curve.JoinCurves','JoinCurves'],'把首尾能够相接的小段曲线接成更长的轮廓。','曲线列表和允许的连接误差。','拼接后的曲线列表。','拼成一条曲线仍可能是开口的，需要另查是否闭合。','loops = G.Curve.JoinCurves(edges, tolerance)','Join'),
  entry('try-plane','判断是否共面',['TryGetPlane'],'尝试找一张能放下整条曲线的平板。','曲线或面，以及检查公差。','成功与否，以及找到的平面；Python中常表现为返回元组。','方向平行不代表处于同一平面；返回失败时不要继续假设能用平面补齐。','ok, plane = curve.TryGetPlane(tolerance)'),
  entry('polyline-points','读取折线顶点',['TryGetPolyline'],'读取一条由直线段组成的轮廓的转折点。','待检查的曲线。','是否能表示为折线，以及折线顶点。','一般自由曲线不一定能直接提取成折线，不能把失败的返回值当成有效顶点。','ok, polyline = curve.TryGetPolyline()'),
  entry('planar-brep','用平面轮廓建面',['Brep.CreatePlanarBreps','CreatePlanarBreps'],'沿闭合且共面的轮廓张起一块平面，像给平面框贴一张纸。','一个或多个平面闭合轮廓，以及公差。','生成的平面Brep列表。','折角开口整体不共面，通常要先找可信的共面子环；生成的面还要接合到外壳。','patches = G.Brep.CreatePlanarBreps(loop, tolerance)','PlanarSrf'),
  entry('cap-planar','封住平面洞口',['CapPlanarHoles'],'尝试把Brep上的平面洞口补齐。','开口Brep和公差。','补齐后的Brep或没有可用结果。','只适用于平面洞口，调用过不代表所有洞口都封住。','capped = shell.CapPlanarHoles(tolerance)','Cap'),
  entry('boolean-intersection','保留重叠部分',['Brep.CreateBooleanIntersection','CreateBooleanIntersection'],'两个实体像相互压在一起的橡皮泥，只留下它们共同占据的部分。','两个实体或实体集合，以及公差。','交集Brep列表。','无重叠时可能没有结果；曲面是否封闭、方向和公差都会影响计算。','pieces = G.Brep.CreateBooleanIntersection(body, cutter, tolerance)','BooleanIntersection'),
  entry('boolean-difference','用一个实体切掉另一个',['Brep.CreateBooleanDifference','CreateBooleanDifference'],'用切割体从主体中挖走它们重叠的空间。','被切的主体、切割体、公差。','剩余的Brep列表，可能分成多块。','参数顺序很重要；主体减去切割体和切割体减去主体不是一回事。','remaining = G.Brep.CreateBooleanDifference(body, cutter, tolerance)','BooleanDifference'),
  entry('boolean-union','合并重叠实体',['Brep.CreateBooleanUnion','CreateBooleanUnion'],'把能够合并的实体连成整体，并处理重叠内部。','实体列表和公差。','合并结果列表。','两个实体只是靠近，不一定能合并；需要检查返回对象数和有效性。','result = G.Brep.CreateBooleanUnion(parts, tolerance)','BooleanUnion'),
  entry('loft','截面放样',['Brep.CreateFromLoft','CreateFromLoft'],'像给一排轮廓套上外皮，形成顺着截面变化的曲面。','按顺序排列的截面曲线、端点与放样方式等。','放样生成的Brep列表。','截面顺序、方向和闭合曲线接缝会影响扭曲；放样不自动保证是封闭实体。','surfaces = G.Brep.CreateFromLoft(sections, start, end, loft_type, False)','Loft'),
  entry('sweep','沿轨道扫掠',['CreateFromSweep'],'让截面沿一条或两条轨道移动，形成曲面。','轨道、截面及扫掠选项。','扫掠曲面或Brep列表。','截面与轨道的位置、方向应配合；结果仍可能需要封口或接合。','surfaces = G.Brep.CreateFromSweep(rail, section, False, tolerance)','Sweep1 / Sweep2'),
  entry('pipe','沿曲线生成管状体',['CreatePipe'],'沿中心线画出有半径的管状外形。','轨道曲线、半径、公差和端部处理选项。','管状Brep列表。','是否封闭取决于端部选项；急转弯可能造成自交。','pipes = G.Brep.CreatePipe(rail, radius, False, cap_mode, True, tolerance, angle_tolerance)','Pipe'),
  entry('box','创建方盒或切割体',['Brep.CreateFromBox','CreateFromBox','Box'],'创建由边界范围限定的方盒，常用来当主体或布尔切割工具。','包围盒、角点或Box对象。','方盒几何。','看到代码建方盒，不代表最终物体就是方盒；它可能只是后续的切割工具。','cutter = G.Brep.CreateFromBox(bounds)','Box'),
  entry('sphere','创建球面基础形',['Sphere'],'先创建球形，再按需要截取或变形。','球心、半径。','球的几何表示，后续可转成Brep。','把球拉成不同长宽高时，先转NURBS再非均匀缩放较可靠，还要检查实际尺寸。','surface = G.Sphere(center, radius).ToNurbsSurface()','Sphere'),
  entry('cylinder','创建圆柱基础形',['Cylinder'],'由底圆和高度定义圆柱。','底部圆与高度。','圆柱几何表示，可转成带端盖的Brep。','封口选项在转换Brep时确定；只有侧面时不算封闭实体。','wheel = G.Cylinder(circle, width).ToBrep(True, True)','Cylinder'),
  entry('circle','定义圆形截面',['Circle'],'在指定平面上定义一个圆。','所在平面或圆心，以及半径。','圆形曲线的几何表示。','圆是一条边界，不是有厚度的实体。','circle = G.Circle(plane, radius)','Circle'),
  entry('polyline','创建折线轮廓',['PolylineCurve'],'依次连接一组点，得到由直线段组成的曲线。','按顺序排列的点。','折线曲线。','需要闭合时，要让最后一点回到起点；乱序点可能产生交叉。','ring = G.PolylineCurve(points + [points[0]])','Polyline'),
  entry('scale-transform','定义缩放变换',['Transform.Scale','Scale'],'建立“应该怎样放大或压缩”的规则。','缩放参考平面或中心，以及各方向比例。','一个变换矩阵；仅建立矩阵还没有改变模型。','X、Y、Z不同比例是非均匀缩放；通常还需对几何调用Transform。','transform = G.Transform.Scale(G.Plane.WorldXY, sx, sy, sz)','Scale / Scale1D / Scale2D'),
  entry('translation-transform','定义平移变换',['Transform.Translation','Translation'],'建立沿指定方向移动一段距离的规则。','移动向量或X、Y、Z位移。','平移变换矩阵。','建立矩阵之后要把它应用到具体几何。','move = G.Transform.Translation(dx, dy, dz)','Move'),
  entry('rotation-transform','定义旋转变换',['Transform.Rotation','Rotation'],'建立绕某个轴或中心转动的规则。','角度、旋转轴、中心等，依所选重载而定。','旋转变换矩阵。','代码角度通常用弧度，不要直接把90当作90度。','turn = G.Transform.Rotation(angle_radians, axis, center)','Rotate / Rotate3D'),
  entry('apply-transform','把变换应用到几何',['GeometryBase.Transform','Transform'],'真正按缩放、移动或旋转规则改变这个几何对象。','现有几何，以及要应用的变换矩阵。','方法返回值及被改变的几何。','通常会改动当前对象；想保留旧形态时先复制。','brep.Transform(transform)'),
  entry('to-brep','转换为Brep',['ToBrep'],'把球、圆柱或其他支持的几何转换成由面与边描述的形式。','原几何及相关转换选项。','Brep。','转换不是接合，也不自动修复坏几何。','brep = cylinder.ToBrep(True, True)'),
  entry('to-nurbs','转换为NURBS表示',['ToNurbsSurface','ToNurbsCurve'],'把支持的曲线或曲面转成便于通用运算的NURBS形式。','原曲线或曲面。','NURBS曲线或曲面。','这一步不是生成新的造型意图；转成NURBS后仍要检查后续变形。这里展示代码接口，不假定存在同名Rhino命令。','surface = sphere.ToNurbsSurface()'),
  entry('trim','修剪几何',['Trim'],'按边界或切割工具去掉不需要的部分。','待修剪几何、切割条件与公差等。','保留下来的几何部分，具体取决于接口。','要检查留下的是哪一侧，不能只因调用没有报错就判定正确。','pieces = brep.Trim(cutter, tolerance)','Trim'),
  entry('split','分割几何',['Split'],'把一个几何拆成若干块，之后再选择需要的部分。','原几何、切割工具与公差等。','分割后的几何列表。','分割本身不等于删除多余部分。','pieces = brep.Split(cutter, tolerance)','Split'),
  entry('flip','翻转面方向',['Flip'],'改变面的朝向，类似把一张纸的正反面标记交换。','当前曲线、曲面或Brep，依实际调用对象而定。','方向改变后的原对象及方法返回值。','不代表把物体整体翻到另一边；实体朝内时可能需要整理方向。','brep.Flip()','Dir / Flip'),
  entry('duplicate','复制几何',['DuplicateBrep','DuplicateFace'],'复制一个独立几何，方便尝试修改而保留原对象。','要复制的Brep或面。','复制的几何。','复制本身不一定改变可见形态，常用于回退或候选尝试。','copy = shell.DuplicateBrep()','Copy'),
  entry('corner-surface','按角点建面',['CreateFromCornerPoints'],'用三个或四个角点定义一块面。','有顺序的角点及公差。','由这些角点形成的Brep。','四点不共面时结果不能当作平面封口；注意角点顺序。','face = G.Brep.CreateFromCornerPoints(a, b, c, d, tolerance)','SrfPt'),
  entry('edge-surface','沿边界曲线建面',['CreateEdgeSurface'],'用若干边界曲线围出一块曲面。','通常为2至4条边界曲线。','边界曲面Brep。','曲面内部形态由算法推算，需要查看实际结果。','face = G.Brep.CreateEdgeSurface(edges)','EdgeSrf'),
  entry('patch','拟合补面',['CreatePatch'],'让一张曲面尽量贴合边界或点，像把柔性布面铺到参考上。','边界或采样几何、曲面设置与拟合参数。','拟合生成的Brep。','拟合不是精确复制边界，接缝和误差需要检查。','patch = G.Brep.CreatePatch(geometry, u_spans, v_spans, tolerance)','Patch'),
  entry('ruled-surface','两条曲线之间建直纹面',['CreateRuledSurface'],'用一组直线连接两条曲线，形成曲面。','两条曲线。','直纹曲面。','曲线方向不一致可能造成扭转；结果可能需要转Brep。','surface = G.NurbsSurface.CreateRuledSurface(a, b)','EdgeSrf（选择两条边界曲线）'),
  entry('extrude','拉出曲面或体积',['CreateExtrusion'],'让截面沿一个方向延伸，形成拉伸造型。','轮廓曲线与方向或路径等。','拉伸结果，可能是曲面而不是封闭实体。','需要实体时还要考虑轮廓闭合和端盖。','surface = G.Surface.CreateExtrusion(profile, direction)','ExtrudeCrv'),
  entry('surface-brep','把曲面包装为Brep',['CreateFromSurface'],'把已有曲面转换成可以参与Brep运算的对象。','一张曲面。','包含这张面的Brep。','一张面的Brep仍可能是开口的。','brep = G.Brep.CreateFromSurface(surface)'),
  entry('fillet','给边或曲面倒圆',['CreateFilletEdges','CreateFilletSurface'],'把尖锐连接过渡成圆滑曲面。','待处理几何、边或曲面选择、圆角半径和公差。','圆角处理结果。','半径过大或边界复杂时可能失败，必须检查返回结果。','result = G.Brep.CreateFilletEdges(brep, edges, start_radii, end_radii, blend, rail, tolerance)','FilletEdge / FilletSrf'),
  entry('offset','偏移曲线或曲面',['CreateOffsetBrep','Offset'],'沿法线或指定方向挪开一段距离，得到相近的另一层形状。','原几何、偏移距离、方向和公差等。','偏移后的几何。','复杂弯曲处可能自交，偏移也不总能直接形成厚壳。','result = G.Brep.CreateOffsetBrep(brep, distance, solid, extend, tolerance)','Offset / OffsetSrf'),
  entry('rhino-command','运行Rhino命令栏指令',['RhinoApp.RunScript','RunScript','rhinoscriptsyntax.Command','Command'],'把一段命令字符串交给Rhino命令系统执行。','真实命令字符串，以及是否回显等选项。','调用返回值，模型变化仍要检查。','下划线用于英文命令名。运行通常依赖当前文档、选择和命令选项；请核对后再手动尝试。','Rhino.RhinoApp.RunScript("_Join _Enter", False)')
];
export const commandById=id=>COMMANDS.find(command=>command.id===id);
export function searchCommands(query){const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean);return COMMANDS.filter(command=>words.every(word=>(command.title+' '+command.apis.join(' ')+' '+command.plain+' '+command.manual+(command.id.startsWith('boolean-')?' 布尔 Boolean':'')).toLowerCase().includes(word)))}

export function initCommandDictionary(){
  const dialog=document.getElementById('commandDictionaryDialog'),search=document.getElementById('commandSearch'),list=document.getElementById('commandList'),content=document.getElementById('commandDefinition');
  const floating=initFloatingDictionary(dialog,search);
  const add=(tag,value)=>{const el=document.createElement(tag);el.textContent=value;content.append(el);return el};
  function draw(){list.replaceChildren();for(const command of searchCommands(search.value)){const a=document.createElement('a');a.href='#command='+command.id;a.dataset.command=command.id;a.textContent=command.title+' · '+command.apis[0];list.append(a)}if(!list.children.length){const p=document.createElement('p');p.textContent='无匹配指令';list.append(p)}}
  function show(id){const command=commandById(id);content.replaceChildren();if(command){add('h3',command.title);add('code',command.apis.join(' / '));add('p',command.plain);add('h4','输入');add('p',command.inputs);add('h4','输出');add('p',command.outputs);const note=conciseTeachingText(command.note);if(note){add('h4','用法要点');add('p',note)}add('h4','示例');const pre=add('pre','');pre.textContent=command.example;if(command.manual){add('h4','手动操作');add('p',command.manual)}}
    draw();floating.open();
  }
  document.addEventListener('click',event=>{const a=event.target.closest('[data-command]');if(!a||event.ctrlKey||event.metaKey||event.shiftKey)return;event.preventDefault();show(a.dataset.command)});
  document.getElementById('openCommands').onclick=()=>show();search.oninput=draw;document.getElementById('closeCommands').onclick=()=>dialog.close();
  const linked=location.hash.match(/^#command=([a-z-]+)$/);if(linked)show(linked[1]);
}

export function linkCommands(root){
  const aliases=COMMANDS.flatMap(command=>command.apis.map(api=>({api,id:command.id}))).sort((a,b)=>b.api.length-a.api.length);
  const nodes=[],walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);while(walker.nextNode()){const n=walker.currentNode;if(!n.parentElement?.closest('a,button,input,textarea,select,script,style,title,pre,code,[data-no-commands]')&&aliases.some(item=>n.nodeValue.includes(item.api)))nodes.push(n)}
  for(const node of nodes){const value=node.nodeValue,fragment=document.createDocumentFragment(),svg=node.parentElement.namespaceURI==='http://www.w3.org/2000/svg';let index=0,start=0;while(index<value.length){const item=aliases.find(item=>value.startsWith(item.api,index));if(!item){index++;continue}if(index>start)fragment.append(document.createTextNode(value.slice(start,index)));const a=svg?document.createElementNS('http://www.w3.org/2000/svg','a'):document.createElement('a');a.setAttribute('href','#command='+item.id);a.setAttribute('data-command',item.id);a.setAttribute('class','command-link');a.textContent=item.api;fragment.append(a);index+=item.api.length;start=index}if(start<value.length)fragment.append(document.createTextNode(value.slice(start)));node.replaceWith(fragment)}
}
