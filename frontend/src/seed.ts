import { addCommunitySamples } from './stories'
import { date, instant, minute, plus, uid } from './clock'
import type { State, Observation, Recruitment } from './model'
import { item, makeTrip } from './travel'
export function seed(fixed: number | null = null, train = false): State {
  const now = fixed ?? Date.now(),
    today = date(now),
    start = train ? today : plus(today, 2)
  const places = [
    ['lake', '雾岚湖', '云岭', '湖泊', '湖光里，等一场雾散', '北岸观景台', '南入口'],
    ['snow', '梅里雪山', '云南', '雪山', '第一束光，落在雪山上', '飞来寺', '山脚'],
    ['sea', '大鹏半岛', '深圳', '海边', '沿着海岸，追一场日落', '海边栈道', '沙滩'],
    ['town', '丽江古城', '云南', '人文', '在古城，遇见慢时光', '石桥', '古城口'],
    ['hill', '元阳梯田', '云南', '徒步', '在云上，走进梯田', '观景台', '村口'],
    ['art', '海湾美术馆', '深圳', '看展', '海风吹进了美术馆', '展厅', '西门'],
    ['temple', '湖畔博物馆', '云岭', '看展', '沿着湖岸看旧时光', '主馆', '东门'],
    ['city', '松赞林寺', '云南', '人文', '山脚下的一日', '山脚', '广场'],
  ].map(([id, name, city, theme, title, ...spots]) => ({
    id,
    name,
    city,
    theme,
    title,
    photo: id,
    spots: spots.map((name, i) => ({ id: id + i, name })),
  }))
  const users = [
    ['a', '林野', 'girl'],
    ['b', '游客小黎', 'tour'],
    ['c', '远山', 'man'],
    ['d', '阿岚', 'alone'],
  ].map(([id, name, avatar]) => ({
    id,
    name,
    avatar,
    likes: [],
    favorites: [],
    follows: id === 'a' ? ['b', 'd'] : [],
  }))
  const observations: Observation[] = []
  function observe(
    place: string,
    user: string,
    ago: number,
    text: string,
    photo: string,
    index = 0,
    fields: Record<string, string> = {},
    sent = ago,
  ) {
    observations.push({
      id: uid(),
      user,
      place,
      spot: place + index,
      observedAt: now - ago * minute,
      createdAt: now - sent * minute,
      fields,
      text,
      images: photo ? [photo] : [],
      helpful: [],
      changed: [],
      reports: [],
    })
  }
  observe('lake', 'b', 12, '雾薄了，能看见对岸，山顶还在云里。', 'blue', 0, { 能见度: '一般' })
  observe('lake', 'c', 29, '停车场还有位置，入口排了十分钟。', 'path', 1, { 停车: '有空位' })
  observe('lake', 'd', 84, '全是白雾，湖面也看不到。', 'fog', 0, { 能见度: '很低' }, 2)
  observe('snow', 'd', 9, '云层在往东飘，主峰露出来了一会儿。', 'snow')
  observe('snow', 'c', 32, '山脚起雾，树梢挂着水珠。', 'cloud', 1)
  observe('sea', 'c', 18, '风有点大，栈道上人不多。', 'coast')
  observe('sea', 'b', 52, '沙滩的礁石边有人在拍照。', 'sea', 1)
  observe('town', 'd', 28, '桥下的水很清，倒影好看。', 'town')
  const posts = [
    [
      'snow',
      '摄影',
      '日照金山，值得凌晨五点的闹钟',
      '在飞来寺住了一晚。没等到漫天霞光，却在收起相机前，看见第一束金色落在山尖。\n\n给清晨多留半小时，也别忘了带一杯热茶。',
      'snow alone',
      'snow city',
    ],
    [
      'town',
      '人文',
      '沿着溪水，慢慢走完丽江古城',
      '从石桥出发，沿水渠走进小巷。过了两座桥，在木窗旁坐下来，听了一下午的水声。',
      'town temple',
      'town city',
    ],
    [
      'sea',
      '海边',
      '深圳向西，追一场橘子色的日落',
      '从美术馆出发，傍晚沿海岸慢慢走。太阳没入海平线后，天空又红了十分钟。',
      'sea dusk',
      'art sea',
    ],
    [
      'hill',
      '徒步',
      '山野来信，和朋友走进秋天',
      '我们背着相机走过山脊，轮流在前面带路。最后一段下坡，云雾间的梯田忽然亮了。',
      'walk hill',
      'hill town',
    ],
    [
      'lake',
      '攻略',
      '等雾散的半小时，我们在湖边吃了早饭',
      '先去北岸观景台，带上早餐和热咖啡。如果雾迟迟不散，就去湖畔博物馆看展。',
      'woods fog',
      'lake',
    ],
    [
      'town',
      '美食',
      '一碗热汤，叫醒古城的早晨',
      '在巷子尽头坐下，给汤面加一小勺辣椒，早市的声音从窗外慢慢传来。',
      'food town',
      'town',
    ],
    [
      'art',
      '人文',
      '在海边，留半天时间看展',
      '从入口一直走到最深处的白色展厅。出来的时候，海风刚好吹散午后的闷热。',
      'art hall',
      'art sea',
    ],
    [
      'city',
      '攻略',
      '去往高原的那班慢车',
      '车窗像一个取景框。行李放好后，就这样看着树影一格一格后退。第二天才开始逛古城。',
      'train city',
      'city town',
    ],
    [
      'hill',
      '摄影',
      '光落在层层叠叠的田埂上',
      '不赶清晨，在午后等云移动。光从云缝漏下，山谷一点一点变成金色。',
      'hill hike',
      'hill',
    ],
    [
      'sea',
      '海边',
      '把周末留给海浪和沙滩',
      '天色暗下来时，坐在沙滩上听海。没有特别的路线，沿着潮水留下的线往回走。',
      'coast sea',
      'sea',
    ],
    [
      'lake',
      '徒步',
      '沿北岸走到森林尽头',
      '松针铺满了小径，路的尽头是一片安静的水。返程时在博物馆门前歇脚。',
      'path blue',
      'lake temple',
    ],
  ].map(([place, theme, title, body, pics, route], i) => ({
    id: 'n' + i,
    place,
    author: ['b', 'd', 'c'][i % 3],
    title,
    theme,
    body,
    images: pics.split(' '),
    route: route.split(' '),
    likes: [328, 186, 242, 97, 113, 64, 86, 159, 42, 75, 29][i],
    comments: [{ id: uid(), user: 'c', text: '好喜欢这组照片的光线，已经记进下次的计划了。' }],
  }))
  const main = makeTrip('a', '云南六日 · 湖畔与雪山', start, 6, 'snow')
  main.id = 'yunnan'
  const day = (n: number) => plus(start, n)
  const ticket = item(start, '火车', '示例南站 → 丽江', {
    start: instant(start, '10:30'),
    end: instant(start, '13:20'),
    from: '示例南站',
    to: '丽江站',
    code: 'VS103',
    seat: '03 车 08A',
    status: '已订',
    price: 16800,
    shareTime: true,
    sharePlace: true,
    reminders: [{ user: 'a', event: '出门', minutes: 15, road: 45, buffer: 30, version: 1, since: now }],
  })
  main.items = [
    item(start, '景点', '雾岚湖', {
      place: 'lake',
      start: instant(start, '07:00'),
      end: instant(start, '08:15'),
      shareTime: true,
      sharePlace: true,
    }),
    ticket,
    item(start, '住宿', '古城听溪客栈', {
      start: instant(start, '14:00'),
      end: instant(day(2), '12:00'),
      price: 58800,
      address: '示例巷 6 号',
      shareTime: true,
      status: '已订',
    }),
    item(start, '景点', '丽江古城', {
      place: 'town',
      start: instant(start, '16:00'),
      end: instant(start, '18:00'),
      shareTime: true,
      sharePlace: true,
    }),
    ...['town', 'city', 'snow', 'snow', 'hill'].map((p, i) =>
      item(day(i + 1), '景点', places.find((a) => a.id === p)!.name, {
        place: p,
        start: instant(day(i + 1), '09:30'),
        sharePlace: true,
        shareTime: true,
      }),
    ),
  ]
  const short = makeTrip('a', '深圳海边日落摄影', day(9), 1, 'sea')
  short.id = 'sunset'
  short.items = ['art', 'sea'].map((p, i) =>
    item(day(9), '景点', places.find((a) => a.id === p)!.name, {
      place: p,
      start: instant(day(9), i ? '17:10' : '14:00'),
      shareTime: true,
      sharePlace: true,
    }),
  )
  const mates: Recruitment[] = [
    [
      'a',
      'sea',
      '摄影',
      '大鹏半岛，找人一起拍日落',
      '深圳',
      '日落前一小时碰面，互相拍照，拍完一起去吃海鲜。',
    ],
    ['b', 'snow', '观星', '雪山脚下等银河', '丽江', '想找几个喜欢星空的朋友，带上三脚架一起出发。'],
    ['c', 'hill', '徒步', '一起走过梯田和村落', '昆明', '轻装出发，每小时休息一次，沿途拍照。'],
    ['d', 'art', '看展', '周末看展，顺路喝杯咖啡', '深圳', '看完特展一起聊聊喜欢的作品。'],
    ['a', 'town', '城市漫步', '穿过古城的六日慢旅行', '深圳', '从湖畔走到古城，再去看雪山。'],
  ].map(([owner, place, interest, name, from, body], i) => ({
    id: 'm' + i,
    owner,
    place,
    interest,
    name,
    from,
    body,
    start: i === 4 ? start : day(i + 9),
    end: i === 4 ? day(5) : day(9 + i + (i === 1 ? 2 : 0)),
    limit: i ? 4 : 2,
    budget: [180, 980, 360, 120, 4000][i] * 100,
    pace: '慢慢走',
    trip: i === 0 ? short.id : i === 4 ? main.id : '',
    apps: [],
    group: {
      members: [{ user: owner, edit: true }],
      options: i ? ['town', 'hill'] : ['art', 'sea'],
      votes: {},
      chat: [{ user: owner, text: '欢迎加入，先选个备选地点吧。', at: now }],
    },
  }))
  return addCommunitySamples({
    schemaVersion: 1,
    user: 'a',
    fixed,
    users,
    places,
    observations,
    posts,
    mates,
    trips: [main, short],
    messages: [
      {
        id: uid(),
        user: 'a',
        text: '云南六日行程已就绪，查看车次与出门时间',
        at: now,
        url: '/trips/yunnan?item=' + ticket.id,
        read: false,
      },
    ],
  })
}
