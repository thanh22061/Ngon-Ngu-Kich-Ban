/**
 * SportZone Frontend API Client
 * Kết nối trực tiếp tới Backend Express (/api/v1)
 * Tích hợp cơ chế Fallback thông minh nếu MySQL chưa khởi chạy để đảm bảo Demo luôn hoạt động 100%
 */

const API_BASE = window.location.port === '5173'
  ? 'http://localhost:5000/api/v1'
  : '/api/v1';

const { ROLES, isAdmin } = window.SZRoles;

// Dữ liệu chuẩn đồng bộ với src/prisma/seed.js (dùng khi MySQL chưa bật)
const INITIAL_FALLBACK_STATE = {
  users: [
    { id: 1, fullName: 'Quản Trị Viên SportZone', email: 'thanh220906@gmail.com', phone: '0901000001', password: '123456', role: 'ADMIN', status: 'ACTIVE' },
    { id: 2, fullName: 'Quản Trị EPU Arena', email: 'epu.arena@gmail.com', phone: '0987654321', password: 'password123', role: 'ADMIN', status: 'ACTIVE' },
    { id: 3, fullName: 'Quản Trị CLB Hồ Tùng Mậu', email: 'hotungmau.badminton@gmail.com', phone: '0912345678', password: 'password123', role: 'ADMIN', status: 'ACTIVE' },
    { id: 4, fullName: 'Nguyễn Công Sơn', email: 'son.nguyen@gmail.com', phone: '0981031010', password: 'password123', role: 'CUSTOMER', status: 'ACTIVE' },
    { id: 5, fullName: 'Nguyễn Văn Quang', email: 'quang.nguyen@gmail.com', phone: '0981031020', password: 'password123', role: 'CUSTOMER', status: 'ACTIVE' },
  ],
  sports: [
  {
    "id": 1,
    "name": "Pickleball",
    "slug": "pickleball",
    "description": "Môn thể thao vợt phát triển nhanh nhất thế giới, kết hợp giữa quần vợt, bóng bàn và cầu lông.",
    "icon": "🏓",
    "_count": {
      "venues": 20
    }
  },
  {
    "id": 2,
    "name": "Cầu lông",
    "slug": "cau-long",
    "description": "Cầu lông phong trào và thi đấu chuyên nghiệp với thảm PVC Taraflex đạt chuẩn.",
    "icon": "🏸",
    "_count": {
      "venues": 20
    }
  },
  {
    "id": 3,
    "name": "Bóng đá mini",
    "slug": "bong-da-mini",
    "description": "Sân bóng cỏ nhân tạo 5 người và 7 người, hệ thống thoát nước hiện đại.",
    "icon": "⚽",
    "_count": {
      "venues": 20
    }
  },
  {
    "id": 4,
    "name": "Tennis",
    "slug": "tennis",
    "description": "Sân quần vợt tiêu chuẩn mặt cứng Acrylic trong nhà và ngoài trời.",
    "icon": "🎾",
    "_count": {
      "venues": 20
    }
  },
  {
    "id": 5,
    "name": "Bóng rổ",
    "slug": "bong-ro",
    "description": "Sân bóng rổ 3x3 và 5x5 mặt sàn gỗ và Acrylic tiêu chuẩn FIBA.",
    "icon": "🏀",
    "_count": {
      "venues": 20
    }
  }
],
  facilities: [
    { id: 1, name: 'Đèn chiếu sáng tiêu chuẩn 800 Lux', icon: 'Lightbulb' },
    { id: 2, name: 'Wifi tốc độ cao miễn phí', icon: 'Wifi' },
    { id: 3, name: 'Bãi đỗ ô tô rộng rãi', icon: 'Car' },
    { id: 4, name: 'Căn tin máy lạnh & nước uống', icon: 'Coffee' },
    { id: 5, name: 'Phòng thay đồ & tắm nóng lạnh', icon: 'Bath' },
  ],
  venues: [
  {
    "id": 1,
    "ownerId": 2,
    "sportId": 1,
    "name": "Cụm Sân Pickleball Điện Lực (EPU Arena)",
    "slug": "epu-arena-pickleball",
    "address": "235 Hoàng Quốc Việt, Cổ Nhuế 1",
    "district": "Bắc Từ Liêm",
    "city": "Hà Nội",
    "description": "Cụm 6 sân Pickleball tiêu chuẩn quốc tế USAPA, thảm thi đấu giảm chấn cao cấp, có mái che vòm thép.",
    "phone": "0987654321",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 21.0468,
    "longitude": 105.7852,
    "ratingAvg": 4.9,
    "reviewCount": 48,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 2,
    "ownerId": 3,
    "sportId": 1,
    "name": "Pickleball Sunrise Cầu Giấy",
    "slug": "pickleball-sunrise-cau-giay",
    "address": "88 Trần Thái Tông, Dịch Vọng Hậu",
    "district": "Cầu Giấy",
    "city": "Hà Nội",
    "description": "4 sân Pickleball trong nhà điều hòa mát lạnh quanh năm, sàn chống trượt, có HLV chuyên nghiệp.",
    "phone": "0912345678",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.0328,
    "longitude": 105.7896,
    "ratingAvg": 4.8,
    "reviewCount": 36,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 3,
    "ownerId": 2,
    "sportId": 1,
    "name": "Pickleball Mỹ Đình Arena",
    "slug": "pickleball-my-dinh-arena",
    "address": "15 Lê Đức Thọ, Mỹ Đình 2",
    "district": "Nam Từ Liêm",
    "city": "Hà Nội",
    "description": "6 sân Pickleball ngoài trời và có mái che, khán đài mini, bãi đỗ xe máy và ô tô cực rộng.",
    "phone": "0988776655",
    "openTime": "05:30",
    "closeTime": "23:00",
    "latitude": 21.0285,
    "longitude": 105.7682,
    "ratingAvg": 4.7,
    "reviewCount": 42,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 4,
    "ownerId": 3,
    "sportId": 1,
    "name": "Tây Hồ Pickleball & Social Club",
    "slug": "tay-ho-pickleball-social-club",
    "address": "68 Đặng Thai Mai, Quảng An",
    "district": "Tây Hồ",
    "city": "Hà Nội",
    "description": "5 sân Pickleball view hồ Tây lộng gió, mặt sân Cushion 8 lớp chuẩn PPA Tour, có quầy cafe cao cấp.",
    "phone": "0988112233",
    "openTime": "05:30",
    "closeTime": "23:00",
    "latitude": 21.0645,
    "longitude": 105.824,
    "ratingAvg": 4.9,
    "reviewCount": 64,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 5,
    "ownerId": 2,
    "sportId": 1,
    "name": "Pickleball Bách Khoa Arena",
    "slug": "pickleball-bach-khoa-arena",
    "address": "40 Tạ Quang Bửu, Bách Khoa",
    "district": "Hai Bà Trưng",
    "city": "Hà Nội",
    "description": "6 sân Pickleball mái che vòm thép cao 9m, đèn LED không chói, điểm giao lưu sôi động nhất khu Bách - Kinh - Xây.",
    "phone": "0977665544",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 21.0042,
    "longitude": 105.8476,
    "ratingAvg": 4.8,
    "reviewCount": 52,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 6,
    "ownerId": 3,
    "sportId": 1,
    "name": "Pickleball Royal Hà Đông",
    "slug": "pickleball-royal-ha-dong",
    "address": "210 Quang Trung, Hà Cầu",
    "district": "Hà Đông",
    "city": "Hà Nội",
    "description": "5 sân thi đấu chuẩn quốc tế, phòng chờ máy lạnh, đỗ ô tô miễn phí ngay cửa sân.",
    "phone": "0966554433",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 20.9685,
    "longitude": 105.772,
    "ratingAvg": 4.6,
    "reviewCount": 29,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 7,
    "ownerId": 2,
    "sportId": 1,
    "name": "The D7 Pickleball Club Mễ Trì",
    "slug": "the-d7-pickleball-club-me-tri",
    "address": "KĐT Mễ Trì Hạ, Mễ Trì",
    "district": "Nam Từ Liêm",
    "city": "Hà Nội",
    "description": "Cụm 4 sân thiết kế chuẩn giải đấu, có camera bắt lỗi vạch line tự động, phòng tắm nước nóng hiện đại.",
    "phone": "0934567890",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 21.0145,
    "longitude": 105.7812,
    "ratingAvg": 4.8,
    "reviewCount": 38,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 8,
    "ownerId": 3,
    "sportId": 1,
    "name": "D-Pickleball Complex Trung Hòa",
    "slug": "d-pickleball-complex-trung-hoa",
    "address": "117 Trần Duy Hưng, Trung Hòa",
    "district": "Cầu Giấy",
    "city": "Hà Nội",
    "description": "Vị trí đắc địa ngay trung tâm Cầu Giấy, 4 sân thảm chuyên dụng êm chân, phù hợp giao lưu sau giờ làm việc.",
    "phone": "0945678901",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 21.0085,
    "longitude": 105.7995,
    "ratingAvg": 4.7,
    "reviewCount": 45,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 9,
    "ownerId": 2,
    "sportId": 1,
    "name": "Pickleball Keng Club Ba Đình",
    "slug": "pickleball-keng-club-ba-dinh",
    "address": "10 Trấn Vũ, Quán Thánh",
    "district": "Ba Đình",
    "city": "Hà Nội",
    "description": "Sân chơi thể thao phong cách trẻ trung bên hồ Trúc Bạch, có cho thuê vợt xịn Selkirk, Franklin.",
    "phone": "0922334455",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.0425,
    "longitude": 105.839,
    "ratingAvg": 4.9,
    "reviewCount": 56,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 10,
    "ownerId": 3,
    "sportId": 1,
    "name": "Sân Pickleball Thăng Long Đống Đa",
    "slug": "san-pickleball-thang-long-dong-da",
    "address": "102 Thái Thịnh, Thịnh Quang",
    "district": "Đống Đa",
    "city": "Hà Nội",
    "description": "3 sân trong nhà trần cao thoáng, ánh sáng LED chuẩn 750 Lux, dịch vụ giải khát và căng vợt tại chỗ.",
    "phone": "0911223388",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 21.0115,
    "longitude": 105.8195,
    "ratingAvg": 4.6,
    "reviewCount": 31,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 11,
    "ownerId": 2,
    "sportId": 1,
    "name": "Pickleball Thanh Xuân Central",
    "slug": "pickleball-thanh-xuan-central",
    "address": "282 Nguyễn Huy Tưởng, Thanh Xuân Trung",
    "district": "Thanh Xuân",
    "city": "Hà Nội",
    "description": "Cụm sân có mái che di động hiện đại, không gian rộng rãi, bảo vệ trông xe chu đáo.",
    "phone": "0933221100",
    "openTime": "05:30",
    "closeTime": "23:00",
    "latitude": 20.9982,
    "longitude": 105.8042,
    "ratingAvg": 4.7,
    "reviewCount": 34,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 12,
    "ownerId": 3,
    "sportId": 1,
    "name": "Sân Pickleball Eco Green Nguyễn Xiển",
    "slug": "san-pickleball-eco-green-nguyen-xien",
    "address": "286 Nguyễn Xiển, Tân Triều",
    "district": "Thanh Xuân",
    "city": "Hà Nội",
    "description": "Nằm trong khuôn viên xanh mát, 4 sân thi đấu thoáng đãng, mặt sân Acrylic 8 lớp cao cấp.",
    "phone": "0989001122",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 20.9855,
    "longitude": 105.8085,
    "ratingAvg": 4.8,
    "reviewCount": 41,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 13,
    "ownerId": 2,
    "sportId": 1,
    "name": "Pickleball Gamuda City Hoàng Mai",
    "slug": "pickleball-gamuda-city-hoang-mai",
    "address": "KĐT Gamuda Gardens, Trần Phú",
    "district": "Hoàng Mai",
    "city": "Hà Nội",
    "description": "Không gian resort xanh mát, cụm 5 sân tiêu chuẩn quốc tế, hồ bơi và khu ẩm thực liền kề.",
    "phone": "0901234567",
    "openTime": "06:00",
    "closeTime": "22:00",
    "latitude": 20.9712,
    "longitude": 105.8645,
    "ratingAvg": 4.9,
    "reviewCount": 55,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 14,
    "ownerId": 3,
    "sportId": 1,
    "name": "Vinhomes Riverside Pickleball Club",
    "slug": "vinhomes-riverside-pickleball-club",
    "address": "KĐT Vinhomes Riverside, Việt Hưng",
    "district": "Long Biên",
    "city": "Hà Nội",
    "description": "Cụm sân đẳng cấp 5 sao bên kênh đào sinh thái, trang thiết bị tối tân, dịch vụ chuyên nghiệp.",
    "phone": "0912999888",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.0515,
    "longitude": 105.908,
    "ratingAvg": 5,
    "reviewCount": 72,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 15,
    "ownerId": 2,
    "sportId": 1,
    "name": "Sân Pickleball An Khánh Golden Silk",
    "slug": "san-pickleball-an-khanh-golden-silk",
    "address": "KĐT Nam An Khánh, An Khánh",
    "district": "Hoài Đức",
    "city": "Hà Nội",
    "description": "Cụm 4 sân rộng rãi không gian mở, bãi đỗ xe không giới hạn, giá thuê cực kỳ hợp lý cho hội nhóm.",
    "phone": "0978112233",
    "openTime": "05:30",
    "closeTime": "22:30",
    "latitude": 20.9995,
    "longitude": 105.7315,
    "ratingAvg": 4.6,
    "reviewCount": 25,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 16,
    "ownerId": 3,
    "sportId": 1,
    "name": "Sân Pickleball Công Viên Cầu Giấy",
    "slug": "san-pickleball-cong-vien-cau-giay",
    "address": "Phố Thành Thái, Dịch Vọng",
    "district": "Cầu Giấy",
    "city": "Hà Nội",
    "description": "Nằm ngay cạnh công viên hồ điều hòa, không khí trong lành, mặt sân mới nâng cấp năm 2026.",
    "phone": "0967889900",
    "openTime": "05:30",
    "closeTime": "23:00",
    "latitude": 21.0298,
    "longitude": 105.7925,
    "ratingAvg": 4.8,
    "reviewCount": 49,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 17,
    "ownerId": 2,
    "sportId": 1,
    "name": "Sân Pickleball Ocean Park Gia Lâm",
    "slug": "san-pickleball-ocean-park-gia-lam",
    "address": "KĐT Vinhomes Ocean Park, Đa Tốn",
    "district": "Gia Lâm",
    "city": "Hà Nội",
    "description": "Hệ thống sân Pickleball phong cách biển hồ, đầy đủ tiện ích thể thao gym, bơi, cafe xung quanh.",
    "phone": "0983445566",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 20.9935,
    "longitude": 105.9455,
    "ratingAvg": 4.9,
    "reviewCount": 67,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 18,
    "ownerId": 3,
    "sportId": 1,
    "name": "Sân Pickleball Đảo Ngọc Trúc Bạch",
    "slug": "san-pickleball-dao-ngoc-truc-bach",
    "address": "18 Ngũ Xã, Trúc Bạch",
    "district": "Ba Đình",
    "city": "Hà Nội",
    "description": "Vị trí độc đáo giữa lòng phố cổ Ba Đình, mặt sân êm ái, câu lạc bộ quy tụ nhiều tay vợt phong trào kỳ cựu.",
    "phone": "0904556677",
    "openTime": "06:00",
    "closeTime": "22:00",
    "latitude": 21.0455,
    "longitude": 105.842,
    "ratingAvg": 4.7,
    "reviewCount": 39,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 19,
    "ownerId": 2,
    "sportId": 1,
    "name": "Smart City Pickleball Hub",
    "slug": "smart-city-pickleball-hub",
    "address": "KĐT Vinhomes Smart City, Tây Mỗ",
    "district": "Nam Từ Liêm",
    "city": "Hà Nội",
    "description": "Công viên thể thao quy mô lớn nhất phía Tây, 6 sân Pickleball đèn LED cao áp chuẩn thi đấu.",
    "phone": "0915667788",
    "openTime": "05:30",
    "closeTime": "23:00",
    "latitude": 21.0055,
    "longitude": 105.7485,
    "ratingAvg": 4.9,
    "reviewCount": 58,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 20,
    "ownerId": 3,
    "sportId": 1,
    "name": "Sân Pickleball Ciputra Club Nam Thăng Long",
    "slug": "san-pickleball-ciputra-club-nam-thang-long",
    "address": "KĐT Ciputra, Xuân Đỉnh",
    "district": "Bắc Từ Liêm",
    "city": "Hà Nội",
    "description": "Sân bóng nằm trong khuôn viên Ciputra Club sang trọng, mặt sân Cushion chống chấn động bảo vệ khớp gối.",
    "phone": "0926778899",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.0825,
    "longitude": 105.7945,
    "ratingAvg": 4.9,
    "reviewCount": 43,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 21,
    "ownerId": 2,
    "sportId": 2,
    "name": "CLB Cầu Lông Hồ Tùng Mậu",
    "slug": "clb-cau-long-ho-tung-mau",
    "address": "126 Hồ Tùng Mậu, Mai Dịch",
    "district": "Cầu Giấy",
    "city": "Hà Nội",
    "description": "8 sân thảm Taraflex dày 4.5mm, trần cao 11m thoáng mát, không chói đèn, đỗ ô tô thoải mái.",
    "phone": "0912345678",
    "openTime": "05:30",
    "closeTime": "23:00",
    "latitude": 21.0375,
    "longitude": 105.7745,
    "ratingAvg": 4.8,
    "reviewCount": 35,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 22,
    "ownerId": 3,
    "sportId": 2,
    "name": "CLB Cầu Lông Thanh Xuân Smash",
    "slug": "clb-cau-long-thanh-xuan-smash",
    "address": "72 Nguyễn Trãi, Thượng Đình",
    "district": "Thanh Xuân",
    "city": "Hà Nội",
    "description": "6 sân cầu lông thảm PVC, đèn LED chống chói, có cho thuê vợt và bán cầu thi đấu tại chỗ.",
    "phone": "0987654321",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 20.9988,
    "longitude": 105.8145,
    "ratingAvg": 4.5,
    "reviewCount": 40,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 23,
    "ownerId": 2,
    "sportId": 2,
    "name": "Nhà Thi Đấu Cầu Lông Hoàng Cầu",
    "slug": "nha-thi-dau-cau-long-hoang-cau",
    "address": "25 Hoàng Cầu, Ô Chợ Dừa",
    "district": "Đống Đa",
    "city": "Hà Nội",
    "description": "5 sân tiêu chuẩn thi đấu, trần cao 10m, thông gió tốt, thường xuyên tổ chức giải phong trào.",
    "phone": "0912345678",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.0168,
    "longitude": 105.8224,
    "ratingAvg": 4.8,
    "reviewCount": 33,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 24,
    "ownerId": 3,
    "sportId": 2,
    "name": "CLB Cầu Lông Ciputra Tây Hồ",
    "slug": "clb-cau-long-ciputra-tay-ho",
    "address": "Khu đô thị Nam Thăng Long, Phú Thượng",
    "district": "Tây Hồ",
    "city": "Hà Nội",
    "description": "6 sân thảm Yonex tiêu chuẩn quốc tế BWF, hệ thống điều hòa trung tâm và phòng tắm nóng lạnh.",
    "phone": "0933445566",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.0795,
    "longitude": 105.8035,
    "ratingAvg": 4.9,
    "reviewCount": 51,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 25,
    "ownerId": 2,
    "sportId": 2,
    "name": "Sân Cầu Lông Đền Lừ Arena",
    "slug": "san-cau-long-den-lu-arena",
    "address": "Công viên Hồ Đền Lừ, Hoàng Văn Thụ",
    "district": "Hoàng Mai",
    "city": "Hà Nội",
    "description": "5 sân cầu lông trong nhà thoáng rộng, mặt thảm Taraflex êm chân, giá ưu đãi cho học sinh sinh viên.",
    "phone": "0944556677",
    "openTime": "05:30",
    "closeTime": "22:30",
    "latitude": 20.984,
    "longitude": 105.8585,
    "ratingAvg": 4.6,
    "reviewCount": 28,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 26,
    "ownerId": 3,
    "sportId": 2,
    "name": "CLB Cầu Lông ĐH Sư Phạm Hà Nội",
    "slug": "clb-cau-long-dh-su-pham-ha-noi",
    "address": "136 Xuân Thủy, Dịch Vọng Hậu",
    "district": "Cầu Giấy",
    "city": "Hà Nội",
    "description": "Nhà thi đấu trường ĐH Sư Phạm, 6 sân thảm chống trượt chuẩn, khán đài 500 chỗ, gửi xe tiện lợi.",
    "phone": "0912001144",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.0365,
    "longitude": 105.783,
    "ratingAvg": 4.7,
    "reviewCount": 44,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 27,
    "ownerId": 2,
    "sportId": 2,
    "name": "Sân Cầu Lông Victor Nghĩa Tân",
    "slug": "san-cau-long-victor-nghia-tan",
    "address": "10 Tô Hiệu, Nghĩa Tân",
    "district": "Cầu Giấy",
    "city": "Hà Nội",
    "description": "Sân cầu lông chuyên nghiệp thương hiệu Victor, mặt thảm chính hãng đàn hồi cao, có căn tin mát lạnh.",
    "phone": "0978990011",
    "openTime": "05:30",
    "closeTime": "23:00",
    "latitude": 21.042,
    "longitude": 105.794,
    "ratingAvg": 4.8,
    "reviewCount": 39,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 28,
    "ownerId": 3,
    "sportId": 2,
    "name": "CLB Cầu Lông Nhà Thi Đấu Cầu Giấy",
    "slug": "clb-cau-long-ntd-cau-giay",
    "address": "35 Trần Quý Kiên, Dịch Vọng",
    "district": "Cầu Giấy",
    "city": "Hà Nội",
    "description": "Trung tâm thể dục thể thao quận Cầu Giấy, 8 sân thảm Taraflex đạt chuẩn thi đấu quốc gia.",
    "phone": "0903221199",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.035,
    "longitude": 105.7915,
    "ratingAvg": 4.9,
    "reviewCount": 62,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 29,
    "ownerId": 2,
    "sportId": 2,
    "name": "Sân Cầu Lông Cung Điền Kinh Mỹ Đình",
    "slug": "san-cau-long-cung-dien-kinh-my-dinh",
    "address": "Trần Hữu Dực, Mỹ Đình 1",
    "district": "Nam Từ Liêm",
    "city": "Hà Nội",
    "description": "Cung thi đấu đỉnh cao trong nhà, trần vòm cao 15m không gió lùa, hệ thống đèn chiếu chuẩn Olympic.",
    "phone": "0944112233",
    "openTime": "06:00",
    "closeTime": "22:00",
    "latitude": 21.0265,
    "longitude": 105.761,
    "ratingAvg": 4.9,
    "reviewCount": 54,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 30,
    "ownerId": 3,
    "sportId": 2,
    "name": "CLB Cầu Lông Học Viện Báo Chí",
    "slug": "clb-cau-long-hoc-vien-bao-chi",
    "address": "36 Xuân Thủy, Dịch Vọng Hậu",
    "district": "Cầu Giấy",
    "city": "Hà Nội",
    "description": "4 sân trong nhà không gian ấm cúng, hội tụ các bạn trẻ đam mê cầu lông và câu lạc bộ sinh viên.",
    "phone": "0988665544",
    "openTime": "06:00",
    "closeTime": "22:00",
    "latitude": 21.0358,
    "longitude": 105.7875,
    "ratingAvg": 4.6,
    "reviewCount": 31,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 31,
    "ownerId": 2,
    "sportId": 2,
    "name": "Sân Cầu Lông Đại Học Ngoại Thương",
    "slug": "san-cau-long-dh-ngoai-thuong",
    "address": "91 Chùa Láng, Láng Thượng",
    "district": "Đống Đa",
    "city": "Hà Nội",
    "description": "Nhà thi đấu FTU khang trang sạch đẹp, sàn thảm mới, quạt công nghiệp mát rượi, đỗ xe an toàn.",
    "phone": "0933556677",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.0235,
    "longitude": 105.8055,
    "ratingAvg": 4.7,
    "reviewCount": 40,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 32,
    "ownerId": 3,
    "sportId": 2,
    "name": "CLB Cầu Lông Nhà Thi Đấu Ba Đình",
    "slug": "clb-cau-long-ntd-ba-dinh",
    "address": "115 Quán Thánh, Quán Thánh",
    "district": "Ba Đình",
    "city": "Hà Nội",
    "description": "Sân cầu lông trung tâm quận Ba Đình, cơ sở vật chất hiện đại, có lớp dạy cầu lông từ cơ bản đến nâng cao.",
    "phone": "0904112288",
    "openTime": "05:30",
    "closeTime": "22:30",
    "latitude": 21.041,
    "longitude": 105.836,
    "ratingAvg": 4.8,
    "reviewCount": 47,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 33,
    "ownerId": 2,
    "sportId": 2,
    "name": "Sân Cầu Lông Phúc Xá Ba Đình",
    "slug": "san-cau-long-phuc-xa-ba-dinh",
    "address": "33 Tân Ấp, Phúc Xá",
    "district": "Ba Đình",
    "city": "Hà Nội",
    "description": "4 sân cầu lông giá bình dân gần cầu Long Biên, không gian thoáng đãng, phục vụ nhiệt tình.",
    "phone": "0966443322",
    "openTime": "06:00",
    "closeTime": "22:00",
    "latitude": 21.0485,
    "longitude": 105.848,
    "ratingAvg": 4.5,
    "reviewCount": 26,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 34,
    "ownerId": 3,
    "sportId": 2,
    "name": "Sân Cầu Lông Hai Bà Trưng Minh Khai",
    "slug": "san-cau-long-hbt-minh-khai",
    "address": "458 Minh Khai, Vĩnh Tuy",
    "district": "Hai Bà Trưng",
    "city": "Hà Nội",
    "description": "Khu liên hợp thể thao gần Times City, 5 sân thảm mới coong, phòng tắm nước nóng đầy đủ.",
    "phone": "0915223344",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 20.9985,
    "longitude": 105.867,
    "ratingAvg": 4.8,
    "reviewCount": 43,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 35,
    "ownerId": 2,
    "sportId": 2,
    "name": "Sân Cầu Lông ĐH Bách Khoa Hà Nội",
    "slug": "san-cau-long-dh-bach-khoa",
    "address": "1 Đại Cồ Việt, Bách Khoa",
    "district": "Hai Bà Trưng",
    "city": "Hà Nội",
    "description": "Nhà thi đấu Bách Khoa huyền thoại, 8 sân chuẩn thi đấu sinh viên toàn quốc, giá cực tốt.",
    "phone": "0977119988",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.0055,
    "longitude": 105.845,
    "ratingAvg": 4.7,
    "reviewCount": 59,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 36,
    "ownerId": 3,
    "sportId": 2,
    "name": "Sân Cầu Lông KĐT Định Công",
    "slug": "san-cau-long-kdt-dinh-cong",
    "address": "Trần Điền, Định Công",
    "district": "Hoàng Mai",
    "city": "Hà Nội",
    "description": "Cụm 4 sân cầu lông trong khu đô thị yên tĩnh, mặt sân bảo dưỡng định kỳ hàng tháng.",
    "phone": "0922889900",
    "openTime": "05:30",
    "closeTime": "22:30",
    "latitude": 20.9875,
    "longitude": 105.8365,
    "ratingAvg": 4.6,
    "reviewCount": 33,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 37,
    "ownerId": 2,
    "sportId": 2,
    "name": "Sân Cầu Lông Nhà Thi Đấu Hà Đông",
    "slug": "san-cau-long-ntd-ha-dong",
    "address": "182 Quang Trung, Hà Cầu",
    "district": "Hà Đông",
    "city": "Hà Nội",
    "description": "Nhà thi đấu trung tâm Hà Đông, trần vòm thép cao ráo, hệ thống đèn led bảo vệ mắt vận động viên.",
    "phone": "0984556677",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 20.9715,
    "longitude": 105.7765,
    "ratingAvg": 4.7,
    "reviewCount": 41,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 38,
    "ownerId": 3,
    "sportId": 2,
    "name": "Sân Cầu Lông Văn Quán Badminton Club",
    "slug": "san-cau-long-van-quan-club",
    "address": "KĐT Văn Quán, Phúc La",
    "district": "Hà Đông",
    "city": "Hà Nội",
    "description": "5 sân thảm đỏ Taraflex cao cấp quanh hồ Văn Quán mát mẻ, có phòng thay đồ và quầy nước ngọt ngào.",
    "phone": "0919334455",
    "openTime": "05:30",
    "closeTime": "23:00",
    "latitude": 20.9785,
    "longitude": 105.791,
    "ratingAvg": 4.8,
    "reviewCount": 48,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 39,
    "ownerId": 2,
    "sportId": 2,
    "name": "Sân Cầu Lông Bồ Đề Long Biên",
    "slug": "san-cau-long-bo-de-long-bien",
    "address": "128 Bồ Đề, Bồ Đề",
    "district": "Long Biên",
    "city": "Hà Nội",
    "description": "Sân cầu lông ven đê thoáng gió, 4 sân thảm chuyên dụng, chỗ đỗ xe thoải mái cho cả ô tô.",
    "phone": "0906223311",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.0345,
    "longitude": 105.8715,
    "ratingAvg": 4.6,
    "reviewCount": 30,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 40,
    "ownerId": 3,
    "sportId": 2,
    "name": "Sân Cầu Lông Thạch Bàn Arena",
    "slug": "san-cau-long-thach-ban-arena",
    "address": "68 Cổ Linh, Thạch Bàn",
    "district": "Long Biên",
    "city": "Hà Nội",
    "description": "Gần Aeon Mall Long Biên, 6 sân thảm thi đấu chuẩn Yonex, cơ sở vật chất mới tinh, phục vụ tận tâm.",
    "phone": "0938778899",
    "openTime": "05:30",
    "closeTime": "23:00",
    "latitude": 21.0185,
    "longitude": 105.9035,
    "ratingAvg": 4.9,
    "reviewCount": 53,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 41,
    "ownerId": 2,
    "sportId": 3,
    "name": "Tổ Hợp Sân Bóng Mini Thành Phát",
    "slug": "san-bong-mini-thanh-phat",
    "address": "2 Hoàng Minh Giám, Trung Hòa",
    "district": "Cầu Giấy",
    "city": "Hà Nội",
    "description": "4 sân cỏ nhân tạo 5 và 7 người, đèn LED chống lóa, có phòng thay đồ và dịch vụ quay phát trực tiếp.",
    "phone": "0987654321",
    "openTime": "06:00",
    "closeTime": "23:30",
    "latitude": 21.0065,
    "longitude": 105.7982,
    "ratingAvg": 4.7,
    "reviewCount": 52,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 42,
    "ownerId": 3,
    "sportId": 3,
    "name": "Sân Bóng Mini Mỹ Đình Stadium",
    "slug": "san-bong-mini-my-dinh-stadium",
    "address": "Đường Lê Quang Đạo, Mỹ Đình 1",
    "district": "Nam Từ Liêm",
    "city": "Hà Nội",
    "description": "5 sân cỏ nhân tạo chuẩn FIFA, mặt cỏ êm, hệ thống thoát nước ngầm siêu tốc không đọng vũng.",
    "phone": "0912345678",
    "openTime": "06:00",
    "closeTime": "23:30",
    "latitude": 21.0188,
    "longitude": 105.7642,
    "ratingAvg": 4.8,
    "reviewCount": 68,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 43,
    "ownerId": 2,
    "sportId": 3,
    "name": "Sân Bóng Mini Khâm Thiên",
    "slug": "san-bong-mini-kham-thien",
    "address": "120 Khâm Thiên, Trung Phụng",
    "district": "Đống Đa",
    "city": "Hà Nội",
    "description": "3 sân cỏ nhân tạo 5 người giữa trung tâm phố cổ, giá mềm, phù hợp đá giao lưu sau giờ làm việc.",
    "phone": "0987654321",
    "openTime": "16:00",
    "closeTime": "23:30",
    "latitude": 21.0182,
    "longitude": 105.8365,
    "ratingAvg": 4.5,
    "reviewCount": 27,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 44,
    "ownerId": 3,
    "sportId": 3,
    "name": "Sân Bóng Cỏ Nhân Tạo Nguyễn Trãi",
    "slug": "san-bong-co-nhan-tao-nguyen-trai",
    "address": "300 Nguyễn Trãi, Thanh Xuân Trung",
    "district": "Thanh Xuân",
    "city": "Hà Nội",
    "description": "4 sân cỏ nhân tạo 7 người, hệ thống đèn 6 cột cao áp, có bãi giữ xe máy và ô tô an toàn miễn phí.",
    "phone": "0912345678",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 20.9922,
    "longitude": 105.8045,
    "ratingAvg": 4.6,
    "reviewCount": 36,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 45,
    "ownerId": 2,
    "sportId": 3,
    "name": "Tổ Hợp Sân Bóng Đầm Hồng",
    "slug": "to-hop-san-bong-dam-hong",
    "address": "93 Hoàng Văn Thái, Khương Trung",
    "district": "Thanh Xuân",
    "city": "Hà Nội",
    "description": "5 sân bóng 7 người mặt cỏ kim cương mới thay 100%, hệ thống thoát nước siêu tốc, khán đài có mái che.",
    "phone": "0911223344",
    "openTime": "06:00",
    "closeTime": "23:30",
    "latitude": 20.9965,
    "longitude": 105.8255,
    "ratingAvg": 4.8,
    "reviewCount": 55,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 46,
    "ownerId": 3,
    "sportId": 3,
    "name": "Sân Bóng Mini Đại Học Thủy Lợi",
    "slug": "san-bong-mini-dh-thuy-loi",
    "address": "175 Tây Sơn, Trung Liệt",
    "district": "Đống Đa",
    "city": "Hà Nội",
    "description": "Sân bóng vận động ĐH Thủy Lợi, mặt cỏ chất lượng thi đấu SV-League, đèn chiếu sáng cực mạnh.",
    "phone": "0943221100",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 21.0085,
    "longitude": 105.8245,
    "ratingAvg": 4.7,
    "reviewCount": 48,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 47,
    "ownerId": 2,
    "sportId": 3,
    "name": "Sân Bóng Cỏ Nhân Tạo KTX Mễ Trì",
    "slug": "san-bong-ktx-me-tri",
    "address": "182 Lương Thế Vinh, Thanh Xuân Bắc",
    "district": "Thanh Xuân",
    "city": "Hà Nội",
    "description": "Cụm 3 sân 7 người nằm trong khuôn viên KTX Mễ Trì, không khí thể thao náo nhiệt, giá hợp lý.",
    "phone": "0975667788",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 20.9955,
    "longitude": 105.794,
    "ratingAvg": 4.6,
    "reviewCount": 39,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 48,
    "ownerId": 3,
    "sportId": 3,
    "name": "Sân Bóng Mini Cầu Giấy Dịch Vọng",
    "slug": "san-bong-mini-cg-dich-vong",
    "address": "Đường Trần Thái Tông, Dịch Vọng",
    "district": "Cầu Giấy",
    "city": "Hà Nội",
    "description": "Vị trí thuận tiện giữa lòng Cầu Giấy, cỏ mới thay xanh mướt, lưới chắn bóng cao đảm bảo an toàn.",
    "phone": "0988223399",
    "openTime": "06:00",
    "closeTime": "23:30",
    "latitude": 21.0315,
    "longitude": 105.791,
    "ratingAvg": 4.7,
    "reviewCount": 46,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 49,
    "ownerId": 2,
    "sportId": 3,
    "name": "Sân Bóng Cỏ Nhân Tạo Trung Kính Hạ",
    "slug": "san-bong-trung-kinh-ha",
    "address": "Ngõ 43 Trung Kính, Trung Hòa",
    "district": "Cầu Giấy",
    "city": "Hà Nội",
    "description": "4 sân 7 người rộng rãi, có khán đài mini cho cổ động viên, căn tin phục vụ giải khát chu đáo.",
    "phone": "0912445566",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 21.0165,
    "longitude": 105.796,
    "ratingAvg": 4.6,
    "reviewCount": 34,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 50,
    "ownerId": 3,
    "sportId": 3,
    "name": "Sân Bóng Mini Mic An Khánh",
    "slug": "san-bong-mini-mic-an-khanh",
    "address": "KĐT Nam An Khánh, An Khánh",
    "district": "Hoài Đức",
    "city": "Hà Nội",
    "description": "Không gian ngoại thành thoáng mát, cụm 6 sân cỏ nhân tạo chuẩn kích thước, bãi đỗ ô tô bao la.",
    "phone": "0966778811",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 20.996,
    "longitude": 105.735,
    "ratingAvg": 4.8,
    "reviewCount": 42,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 51,
    "ownerId": 2,
    "sportId": 3,
    "name": "Sân Bóng Cỏ Nhân Tạo Cổ Nhuế",
    "slug": "san-bong-co-nhan-tao-co-nhue",
    "address": "Đường Cổ Nhuế, Cổ Nhuế 2",
    "district": "Bắc Từ Liêm",
    "city": "Hà Nội",
    "description": "Sân bóng cỏ nhân tạo chất lượng tốt khu vực Bắc Từ Liêm, giá cả cạnh tranh, cho mượn áo pitch miễn phí.",
    "phone": "0904889911",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 21.0615,
    "longitude": 105.7725,
    "ratingAvg": 4.5,
    "reviewCount": 29,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 52,
    "ownerId": 3,
    "sportId": 3,
    "name": "Sân Bóng Mini Học Viện Cảnh Sát",
    "slug": "san-bong-hv-canh-sat",
    "address": "Cổ Nhuế 2, Bắc Từ Liêm",
    "district": "Bắc Từ Liêm",
    "city": "Hà Nội",
    "description": "Sân bóng sạch đẹp trong khuôn viên Học Viện Cảnh Sát Nhân Dân, an ninh trật tự tuyệt đối an toàn.",
    "phone": "0979334422",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.0665,
    "longitude": 105.768,
    "ratingAvg": 4.7,
    "reviewCount": 37,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 53,
    "ownerId": 2,
    "sportId": 3,
    "name": "Sân Bóng Mini Phúc Xá Ven Sông Hồng",
    "slug": "san-bong-phuc-xa-song-hong",
    "address": "Ngõ 1 Phúc Xá, Ba Đình",
    "district": "Ba Đình",
    "city": "Hà Nội",
    "description": "Tận hưởng gió sông Hồng mát rượi khi chơi bóng, 3 sân cỏ nhân tạo 7 người đèn chiếu sáng hiện đại.",
    "phone": "0936112288",
    "openTime": "06:00",
    "closeTime": "23:30",
    "latitude": 21.046,
    "longitude": 105.852,
    "ratingAvg": 4.6,
    "reviewCount": 33,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 54,
    "ownerId": 3,
    "sportId": 3,
    "name": "Sân Bóng Cỏ Nhân Tạo Hồ Tây Nhật Chiêu",
    "slug": "san-bong-nhat-chieu-tay-ho",
    "address": "Nhật Chiêu, Nhật Tân",
    "district": "Tây Hồ",
    "city": "Hà Nội",
    "description": "Cụm sân bóng sát mép nước Hồ Tây thơ mộng, mặt sân êm ái, bãi gửi xe thông thoáng.",
    "phone": "0918776655",
    "openTime": "06:00",
    "closeTime": "23:30",
    "latitude": 21.0725,
    "longitude": 105.819,
    "ratingAvg": 4.9,
    "reviewCount": 63,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 55,
    "ownerId": 2,
    "sportId": 3,
    "name": "Sân Bóng Mini An Dương Ba Đình",
    "slug": "san-bong-an-duong-ba-dinh",
    "address": "Ngõ 76 An Dương, Yên Phụ",
    "district": "Tây Hồ",
    "city": "Hà Nội",
    "description": "Sân bóng mini mặt cỏ chuẩn, hạt cao su trải đều chống lật cổ chân, dịch vụ nước đá chu đáo.",
    "phone": "0981556633",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 21.0545,
    "longitude": 105.8385,
    "ratingAvg": 4.6,
    "reviewCount": 30,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 56,
    "ownerId": 3,
    "sportId": 3,
    "name": "Sân Bóng Mini Vĩnh Tuy Times City",
    "slug": "san-bong-vinh-tuy-times-city",
    "address": "Ngõ 622 Minh Khai, Vĩnh Tuy",
    "district": "Hai Bà Trưng",
    "city": "Hà Nội",
    "description": "4 sân 7 người nằm liền kề KĐT Times City, địa điểm đá bóng quen thuộc của giới văn phòng quận HBT.",
    "phone": "0902446688",
    "openTime": "06:00",
    "closeTime": "23:30",
    "latitude": 20.997,
    "longitude": 105.869,
    "ratingAvg": 4.7,
    "reviewCount": 49,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 57,
    "ownerId": 2,
    "sportId": 3,
    "name": "Sân Bóng Cỏ Nhân Tạo ĐH Y Hà Nội",
    "slug": "san-bong-dh-y-ha-noi",
    "address": "1 Tôn Thất Tùng, Kim Liên",
    "district": "Đống Đa",
    "city": "Hà Nội",
    "description": "Sân bóng trung tâm ĐH Y Hà Nội, mặt sân cỏ nhân tạo mới thay, đèn LED sáng trưng không góc chết.",
    "phone": "0974889955",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 21.004,
    "longitude": 105.832,
    "ratingAvg": 4.8,
    "reviewCount": 57,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 58,
    "ownerId": 3,
    "sportId": 3,
    "name": "Sân Bóng Mini Kim Giang Hoàng Mai",
    "slug": "san-bong-kim-giang-hoang-mai",
    "address": "Ngõ 120 Kim Giang, Đại Kim",
    "district": "Hoàng Mai",
    "city": "Hà Nội",
    "description": "Cụm 4 sân 7 người mặt cỏ dày dặn, giá mềm, phục vụ trà đá miễn phí cho các đội bóng giao hữu.",
    "phone": "0963112277",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 20.978,
    "longitude": 105.8185,
    "ratingAvg": 4.5,
    "reviewCount": 35,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 59,
    "ownerId": 2,
    "sportId": 3,
    "name": "Sân Bóng Cỏ Nhân Tạo Tân Triều",
    "slug": "san-bong-tan-trieu-ha-dong",
    "address": "Đường Chiến Thắng, Tân Triều",
    "district": "Hà Đông",
    "city": "Hà Nội",
    "description": "Khu vực giáp ranh Thanh Xuân và Hà Đông, giao thông thuận tiện, cỏ nhân tạo đạt chuẩn châu Âu.",
    "phone": "0985221144",
    "openTime": "06:00",
    "closeTime": "23:30",
    "latitude": 20.9765,
    "longitude": 105.7965,
    "ratingAvg": 4.7,
    "reviewCount": 44,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 60,
    "ownerId": 3,
    "sportId": 3,
    "name": "Sân Bóng Mini Sài Đồng Long Biên",
    "slug": "san-bong-sai-dong-long-bien",
    "address": "Phố Sài Đồng, Phúc Đồng",
    "district": "Long Biên",
    "city": "Hà Nội",
    "description": "5 sân bóng cỏ nhân tạo 7 người mặt cỏ mịn êm, có hệ thống phun sương làm mát vào mùa hè.",
    "phone": "0914332211",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 21.038,
    "longitude": 105.9015,
    "ratingAvg": 4.8,
    "reviewCount": 50,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 61,
    "ownerId": 2,
    "sportId": 4,
    "name": "Cụm Sân Tennis Quần Ngựa Ba Đình",
    "slug": "cum-san-tennis-quan-ngua-ba-dinh",
    "address": "30 Văn Cao, Liễu Giai",
    "district": "Ba Đình",
    "city": "Hà Nội",
    "description": "4 sân Tennis tiêu chuẩn ATP mặt cứng US Open, có mái che và dàn đèn cao áp chống lóa mắt.",
    "phone": "0909123123",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.0382,
    "longitude": 105.8152,
    "ratingAvg": 4.8,
    "reviewCount": 37,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 62,
    "ownerId": 3,
    "sportId": 4,
    "name": "Sân Tennis Vinhomes Long Biên Club",
    "slug": "san-tennis-vinhomes-long-bien-club",
    "address": "KĐT Việt Hưng, Phúc Lợi",
    "district": "Long Biên",
    "city": "Hà Nội",
    "description": "4 sân Tennis ngoài trời không gian sinh thái mát rượi, có máy bắn bóng tự động và phòng thay đồ 5 sao.",
    "phone": "0909456456",
    "openTime": "06:00",
    "closeTime": "22:00",
    "latitude": 21.0525,
    "longitude": 105.9085,
    "ratingAvg": 4.9,
    "reviewCount": 31,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 63,
    "ownerId": 2,
    "sportId": 4,
    "name": "Cụm Sân Quần Vợt Dịch Vọng Cầu Giấy",
    "slug": "cum-san-quan-vot-dich-vong",
    "address": "Phố Dịch Vọng Hậu, Dịch Vọng",
    "district": "Cầu Giấy",
    "city": "Hà Nội",
    "description": "Cụm 4 sân quần vợt mặt sân chuẩn giải Grand Slam, đội ngũ nhặt bóng (ball boy) chuyên nghiệp chu đáo.",
    "phone": "0981002233",
    "openTime": "05:30",
    "closeTime": "22:30",
    "latitude": 21.0345,
    "longitude": 105.787,
    "ratingAvg": 4.8,
    "reviewCount": 45,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 64,
    "ownerId": 3,
    "sportId": 4,
    "name": "Sân Tennis Quan Hoa Cầu Giấy",
    "slug": "san-tennis-quan-hoa-cau-giay",
    "address": "Ngõ 165 Cầu Giấy, Quan Hoa",
    "district": "Cầu Giấy",
    "city": "Hà Nội",
    "description": "Sân quần vợt có mái che kiên cố, không ngại mưa nắng, có quầy giải khát và căng cước vợt lấy ngay.",
    "phone": "0912334466",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.036,
    "longitude": 105.8015,
    "ratingAvg": 4.7,
    "reviewCount": 38,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 65,
    "ownerId": 2,
    "sportId": 4,
    "name": "Sân Tennis Khách Sạn Thắng Lợi Tây Hồ",
    "slug": "san-tennis-ks-thang-loi",
    "address": "200 Yên Phụ, Yên Phụ",
    "district": "Tây Hồ",
    "city": "Hà Nội",
    "description": "Sân tennis ven hồ Tây view cực đẹp, thoáng mát, dịch vụ chuẩn khách sạn quốc tế cao cấp.",
    "phone": "0934112288",
    "openTime": "06:00",
    "closeTime": "22:00",
    "latitude": 21.0585,
    "longitude": 105.8335,
    "ratingAvg": 4.9,
    "reviewCount": 52,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 66,
    "ownerId": 3,
    "sportId": 4,
    "name": "Sân Tennis Công Viên Nước Hồ Tây",
    "slug": "san-tennis-cong-vien-nuoc-ho-tay",
    "address": "614 Lạc Long Quân, Nhật Tân",
    "district": "Tây Hồ",
    "city": "Hà Nội",
    "description": "3 sân tennis ngoài trời không khí trong lành lộng gió, đèn chiếu cao áp đêm phục vụ các tay vợt.",
    "phone": "0966442211",
    "openTime": "05:30",
    "closeTime": "22:30",
    "latitude": 21.0715,
    "longitude": 105.816,
    "ratingAvg": 4.7,
    "reviewCount": 36,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 67,
    "ownerId": 2,
    "sportId": 4,
    "name": "Sân Tennis Ciputra Hà Nội",
    "slug": "san-tennis-ciputra-ha-noi",
    "address": "KĐT Nam Thăng Long, Phú Thượng",
    "district": "Tây Hồ",
    "city": "Hà Nội",
    "description": "Sân quần vợt chuẩn quốc tế trong KĐT Ciputra, thảm nảy chuẩn đều, bãi đỗ xe an toàn.",
    "phone": "0977885544",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.081,
    "longitude": 105.801,
    "ratingAvg": 4.9,
    "reviewCount": 59,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 68,
    "ownerId": 3,
    "sportId": 4,
    "name": "Sân Tennis Khu Thể Thao Mỹ Đình",
    "slug": "san-tennis-khu-the-thao-my-dinh",
    "address": "Lê Đức Thọ, Mỹ Đình 1",
    "district": "Nam Từ Liêm",
    "city": "Hà Nội",
    "description": "Cụm 6 sân quần vợt thi đấu SEA Games, mặt sân chuẩn quốc tế nảy bóng tuyệt đỉnh.",
    "phone": "0903889922",
    "openTime": "05:30",
    "closeTime": "23:00",
    "latitude": 21.0235,
    "longitude": 105.7655,
    "ratingAvg": 4.8,
    "reviewCount": 63,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 69,
    "ownerId": 2,
    "sportId": 4,
    "name": "Sân Tennis KĐT Mễ Trì Sông Đà",
    "slug": "san-tennis-me-tri-song-da",
    "address": "Phạm Hùng, Mễ Trì",
    "district": "Nam Từ Liêm",
    "city": "Hà Nội",
    "description": "Đối diện tòa nhà Keangnam 72 tầng, 3 sân tennis mặt cứng hiện đại, có giáo viên dạy bài bản.",
    "phone": "0915334477",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.016,
    "longitude": 105.7805,
    "ratingAvg": 4.7,
    "reviewCount": 40,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 70,
    "ownerId": 3,
    "sportId": 4,
    "name": "Sân Tennis Trường ĐH Thể Dục Thể Thao",
    "slug": "san-tennis-dh-tdtt",
    "address": "Cổ Nhuế 1, Bắc Từ Liêm",
    "district": "Bắc Từ Liêm",
    "city": "Hà Nội",
    "description": "Cơ sở đào tạo thể thao chuyên nghiệp, mặt sân nảy êm tay, giá thuê cực tốt cho phong trào.",
    "phone": "0948221199",
    "openTime": "05:30",
    "closeTime": "22:00",
    "latitude": 21.049,
    "longitude": 105.779,
    "ratingAvg": 4.6,
    "reviewCount": 32,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 71,
    "ownerId": 2,
    "sportId": 4,
    "name": "Sân Tennis Bộ Công An Phạm Văn Đồng",
    "slug": "san-tennis-bca-pham-van-dong",
    "address": "47 Phạm Văn Đồng, Mai Dịch",
    "district": "Cầu Giấy",
    "city": "Hà Nội",
    "description": "Sân thể thao kiên cố có mái che, an ninh trật tự tuyệt đối, mặt sân vừa phủ sơn mới.",
    "phone": "0989556611",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.0425,
    "longitude": 105.778,
    "ratingAvg": 4.8,
    "reviewCount": 47,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 72,
    "ownerId": 3,
    "sportId": 4,
    "name": "Sân Tennis Nhà Khách Bộ Quốc Phòng",
    "slug": "san-tennis-bqp-pham-ngu-lao",
    "address": "33A Phạm Ngũ Lão, Phan Chu Trinh",
    "district": "Hoàn Kiếm",
    "city": "Hà Nội",
    "description": "Vị trí hiếm hoi ngay trung tâm quận Hoàn Kiếm gần Nhà Hát Lớn, sân đẹp, cây xanh râm mát.",
    "phone": "0904332277",
    "openTime": "06:00",
    "closeTime": "22:00",
    "latitude": 21.0245,
    "longitude": 105.859,
    "ratingAvg": 4.9,
    "reviewCount": 54,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 73,
    "ownerId": 2,
    "sportId": 4,
    "name": "Sân Tennis Cung Hữu Nghị Việt Xô",
    "slug": "san-tennis-cung-viet-xo",
    "address": "91 Trần Hưng Đạo, Hoàn Kiếm",
    "district": "Hoàn Kiếm",
    "city": "Hà Nội",
    "description": "Điểm đến quen thuộc của các tay vợt phố cổ, giao thông thuận tiện, có chỗ đỗ ô tô rộng rãi.",
    "phone": "0913889900",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.0225,
    "longitude": 105.8455,
    "ratingAvg": 4.7,
    "reviewCount": 41,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 74,
    "ownerId": 3,
    "sportId": 4,
    "name": "Sân Tennis Công Viên Tuổi Trẻ",
    "slug": "san-tennis-cv-tuoi-tre-hbt",
    "address": "99 Võ Thị Sáu, Thanh Nhàn",
    "district": "Hai Bà Trưng",
    "city": "Hà Nội",
    "description": "4 sân tennis ven hồ Tuổi Trẻ, không gian rộng rãi trong lành, dàn đèn led mới thay sáng rực.",
    "phone": "0968112233",
    "openTime": "05:30",
    "closeTime": "23:00",
    "latitude": 21.0065,
    "longitude": 105.854,
    "ratingAvg": 4.8,
    "reviewCount": 48,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 75,
    "ownerId": 2,
    "sportId": 4,
    "name": "Sân Tennis TT Văn Hóa Đống Đa",
    "slug": "san-tennis-ttvh-dong-da",
    "address": "22 Đặng Tiến Đông, Trung Liệt",
    "district": "Đống Đa",
    "city": "Hà Nội",
    "description": "Nằm cạnh gò Đống Đa, 3 sân tennis mặt cứng chất lượng cao, có phòng tắm nóng lạnh đầy đủ.",
    "phone": "0973445588",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.014,
    "longitude": 105.821,
    "ratingAvg": 4.6,
    "reviewCount": 35,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 76,
    "ownerId": 3,
    "sportId": 4,
    "name": "Sân Tennis Đại Học Thủy Lợi",
    "slug": "san-tennis-dh-thuy-loi",
    "address": "175 Tây Sơn, Trung Liệt",
    "district": "Đống Đa",
    "city": "Hà Nội",
    "description": "Sân tennis có mái che vòm cao 12m, không bị chói nắng, thoát gió tự nhiên rất mát.",
    "phone": "0925778899",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.009,
    "longitude": 105.825,
    "ratingAvg": 4.8,
    "reviewCount": 43,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 77,
    "ownerId": 2,
    "sportId": 4,
    "name": "Sân Tennis Bệnh Viện Bạch Mai",
    "slug": "san-tennis-bv-bach-mai",
    "address": "78 Giải Phóng, Phương Mai",
    "district": "Đống Đa",
    "city": "Hà Nội",
    "description": "Sân tennis khuôn viên rộng, không gian yên tĩnh, mặt sân bảo trì thường xuyên đạt chuẩn.",
    "phone": "0984112266",
    "openTime": "05:30",
    "closeTime": "22:00",
    "latitude": 21.0015,
    "longitude": 105.8395,
    "ratingAvg": 4.6,
    "reviewCount": 28,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 78,
    "ownerId": 3,
    "sportId": 4,
    "name": "Sân Tennis TT Thể Thao Thanh Xuân",
    "slug": "san-tennis-tt-thanh-xuan",
    "address": "166 Khuất Duy Tiến, Nhân Chính",
    "district": "Thanh Xuân",
    "city": "Hà Nội",
    "description": "4 sân tennis tiêu chuẩn thi đấu nằm tại ngã tư Khuất Duy Tiến, bãi đỗ xe ô tô cực rộng rãi.",
    "phone": "0908221144",
    "openTime": "05:30",
    "closeTime": "23:00",
    "latitude": 20.9975,
    "longitude": 105.7985,
    "ratingAvg": 4.7,
    "reviewCount": 49,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 79,
    "ownerId": 2,
    "sportId": 4,
    "name": "Sân Tennis Nhà Thi Đấu Hà Đông",
    "slug": "san-tennis-ntd-ha-dong",
    "address": "182 Quang Trung, Hà Cầu",
    "district": "Hà Đông",
    "city": "Hà Nội",
    "description": "3 sân tennis mặt cứng hiện đại của trung tâm Hà Đông, phục vụ câu lạc bộ và khách vãng lai.",
    "phone": "0919445588",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 20.972,
    "longitude": 105.7755,
    "ratingAvg": 4.6,
    "reviewCount": 34,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 80,
    "ownerId": 3,
    "sportId": 4,
    "name": "Sân Tennis Bán Đảo Linh Đàm",
    "slug": "san-tennis-linh-dam-hoang-mai",
    "address": "KĐT Bán Đảo Linh Đàm, Hoàng Liệt",
    "district": "Hoàng Mai",
    "city": "Hà Nội",
    "description": "4 sân tennis bốn bề lộng gió hồ Linh Đàm, không khí cực kỳ trong lành, giá thuê hợp lý.",
    "phone": "0937667799",
    "openTime": "05:30",
    "closeTime": "22:30",
    "latitude": 20.9675,
    "longitude": 105.829,
    "ratingAvg": 4.8,
    "reviewCount": 51,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 81,
    "ownerId": 2,
    "sportId": 5,
    "name": "Hanoi Hoop Arena - Bóng Rổ Chuyên Nghiệp",
    "slug": "hanoi-hoop-arena-bong-ro",
    "address": "18 Phạm Hùng, Mỹ Đình 2",
    "district": "Nam Từ Liêm",
    "city": "Hà Nội",
    "description": "3 sân bóng rổ trong nhà sàn gỗ Maple tiêu chuẩn FIBA, bảng điểm điện tử, máy lạnh 24/7.",
    "phone": "0988776655",
    "openTime": "07:00",
    "closeTime": "22:30",
    "latitude": 21.0298,
    "longitude": 105.7795,
    "ratingAvg": 4.9,
    "reviewCount": 58,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 82,
    "ownerId": 3,
    "sportId": 5,
    "name": "Sân Bóng Rổ Streetball Bách Khoa",
    "slug": "san-bong-ro-streetball-bach-khoa",
    "address": "1 Đại Cồ Việt, Bách Khoa",
    "district": "Hai Bà Trưng",
    "city": "Hà Nội",
    "description": "4 sân bóng rổ 3x3 và 5x5 mặt sơn Acrylic ngoài trời cực chất, đèn chiếu sáng đêm phục vụ giao lưu.",
    "phone": "0977889900",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 21.0068,
    "longitude": 105.8435,
    "ratingAvg": 4.7,
    "reviewCount": 34,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 83,
    "ownerId": 2,
    "sportId": 5,
    "name": "Sân Bóng Rổ Cung Điền Kinh Mỹ Đình",
    "slug": "san-bong-ro-cung-dien-kinh-my-dinh",
    "address": "Trần Hữu Dực, Mỹ Đình 1",
    "district": "Nam Từ Liêm",
    "city": "Hà Nội",
    "description": "Sân bóng rổ trong nhà sàn gỗ nhập khẩu cao cấp, rổ bóng thủy tinh cường lực điều chỉnh độ cao.",
    "phone": "0944889911",
    "openTime": "06:30",
    "closeTime": "22:30",
    "latitude": 21.027,
    "longitude": 105.762,
    "ratingAvg": 4.9,
    "reviewCount": 50,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 84,
    "ownerId": 3,
    "sportId": 5,
    "name": "Sân Bóng Rổ Nhà Thi Đấu Cầu Giấy",
    "slug": "san-bong-ro-ntd-cau-giay",
    "address": "35 Trần Quý Kiên, Dịch Vọng",
    "district": "Cầu Giấy",
    "city": "Hà Nội",
    "description": "Sân bóng rổ tiêu chuẩn thi đấu quận Cầu Giấy, tổ chức nhiều giải bóng rổ học sinh sinh viên Hà Nội.",
    "phone": "0903112244",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.0355,
    "longitude": 105.792,
    "ratingAvg": 4.8,
    "reviewCount": 46,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 85,
    "ownerId": 2,
    "sportId": 5,
    "name": "CLB Bóng Rổ Dịch Vọng Thăng Long",
    "slug": "clb-bong-ro-dich-vong-thang-long",
    "address": "Phố Thành Thái, Dịch Vọng",
    "district": "Cầu Giấy",
    "city": "Hà Nội",
    "description": "Sân bóng rổ ngoài trời mặt sân Acrylic tiêu chuẩn NBA, cộng đồng chơi bóng văn minh nhiệt tình.",
    "phone": "0966551122",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.0285,
    "longitude": 105.7935,
    "ratingAvg": 4.7,
    "reviewCount": 38,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 86,
    "ownerId": 3,
    "sportId": 5,
    "name": "Sân Bóng Rổ ĐH Ngoại Ngữ ĐHQG",
    "slug": "san-bong-ro-dh-ngoai-ngu",
    "address": "2 Phạm Văn Đồng, Dịch Vọng Hậu",
    "district": "Cầu Giấy",
    "city": "Hà Nội",
    "description": "Sân bóng rổ trường Ngoại Ngữ, mặt sân sạch sẽ, nhiều bóng và có trụ bóng rổ đạt chuẩn chiều cao.",
    "phone": "0912889933",
    "openTime": "06:00",
    "closeTime": "22:00",
    "latitude": 21.0395,
    "longitude": 105.782,
    "ratingAvg": 4.6,
    "reviewCount": 35,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 87,
    "ownerId": 2,
    "sportId": 5,
    "name": "Sân Bóng Rổ Tây Hồ Court",
    "slug": "san-bong-ro-tay-ho-court",
    "address": "101 Xuân Diệu, Quảng An",
    "district": "Tây Hồ",
    "city": "Hà Nội",
    "description": "Sân bóng rổ phong cách đường phố quốc tế view hồ Tây, giao lưu với nhiều bạn bè quốc tế.",
    "phone": "0983119955",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 21.062,
    "longitude": 105.8285,
    "ratingAvg": 4.9,
    "reviewCount": 61,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 88,
    "ownerId": 3,
    "sportId": 5,
    "name": "Sân Bóng Rổ THPT Chu Văn An",
    "slug": "san-bong-ro-chu-van-an-tay-ho",
    "address": "10 Thụy Khuê, Thụy Khuê",
    "district": "Tây Hồ",
    "city": "Hà Nội",
    "description": "Sân bóng rổ rợp bóng cây cổ thụ trường Bưởi ven hồ Tây, mặt sân bê tông sơn Acrylic chống trơn trượt.",
    "phone": "0904778811",
    "openTime": "06:00",
    "closeTime": "21:30",
    "latitude": 21.0435,
    "longitude": 105.834,
    "ratingAvg": 4.8,
    "reviewCount": 42,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 89,
    "ownerId": 2,
    "sportId": 5,
    "name": "Sân Bóng Rổ TT Văn Hóa Ba Đình",
    "slug": "san-bong-ro-ttvh-ba-dinh",
    "address": "115 Quán Thánh, Quán Thánh",
    "district": "Ba Đình",
    "city": "Hà Nội",
    "description": "Sân bóng rổ trong nhà có mái che, mặt sân cao su giảm chấn, có lớp học bóng rổ trẻ em hàng tuần.",
    "phone": "0936224488",
    "openTime": "06:00",
    "closeTime": "22:00",
    "latitude": 21.0405,
    "longitude": 105.8355,
    "ratingAvg": 4.7,
    "reviewCount": 36,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 90,
    "ownerId": 3,
    "sportId": 5,
    "name": "Sân Bóng Rổ Nhà Thi Đấu Hoàng Cầu",
    "slug": "san-bong-ro-ntd-hoang-cau",
    "address": "25 Hoàng Cầu, Ô Chợ Dừa",
    "district": "Đống Đa",
    "city": "Hà Nội",
    "description": "Nhà thi đấu Đống Đa, 2 sân bóng rổ tiêu chuẩn quốc gia, trần cao thoáng mát, đỗ xe ô tô thoải mái.",
    "phone": "0918335577",
    "openTime": "06:30",
    "closeTime": "22:30",
    "latitude": 21.0175,
    "longitude": 105.823,
    "ratingAvg": 4.8,
    "reviewCount": 44,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 91,
    "ownerId": 2,
    "sportId": 5,
    "name": "Sân Bóng Rổ SVĐ Hàng Đẫy",
    "slug": "san-bong-ro-hang-day-dong-da",
    "address": "9 Trịnh Hoài Đức, Cát Linh",
    "district": "Đống Đa",
    "city": "Hà Nội",
    "description": "Sân bóng rổ ngoài trời cạnh sân vận động Hàng Đẫy, không khí cuồng nhiệt, đèn đêm sáng như ban ngày.",
    "phone": "0975112266",
    "openTime": "06:00",
    "closeTime": "23:00",
    "latitude": 21.028,
    "longitude": 105.8315,
    "ratingAvg": 4.7,
    "reviewCount": 40,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 92,
    "ownerId": 3,
    "sportId": 5,
    "name": "Sân Bóng Rổ Đại Học Y Hà Nội",
    "slug": "san-bong-ro-dh-y-ha-noi",
    "address": "1 Tôn Thất Tùng, Kim Liên",
    "district": "Đống Đa",
    "city": "Hà Nội",
    "description": "Cụm 3 sân bóng rổ nửa sân và cả sân trong khuôn viên ĐH Y, bảng rổ kính cường lực mới thay.",
    "phone": "0987445511",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.0035,
    "longitude": 105.8315,
    "ratingAvg": 4.8,
    "reviewCount": 49,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 93,
    "ownerId": 2,
    "sportId": 5,
    "name": "Sân Bóng Rổ Công Viên Tuổi Trẻ",
    "slug": "san-bong-ro-cv-tuoi-tre-hbt",
    "address": "99 Võ Thị Sáu, Thanh Nhàn",
    "district": "Hai Bà Trưng",
    "city": "Hà Nội",
    "description": "Sân bóng rổ công viên xanh mát, mặt sân sơn epoxy thể thao ma sát tốt, có quầy giải khát tiện ích.",
    "phone": "0906334499",
    "openTime": "05:30",
    "closeTime": "22:30",
    "latitude": 21.0075,
    "longitude": 105.855,
    "ratingAvg": 4.7,
    "reviewCount": 37,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 94,
    "ownerId": 3,
    "sportId": 5,
    "name": "Sân Bóng Rổ Trường ĐH Xây Dựng",
    "slug": "san-bong-ro-dh-xay-dung",
    "address": "55 Giải Phóng, Đồng Tâm",
    "district": "Hai Bà Trưng",
    "city": "Hà Nội",
    "description": "Cái nôi bóng rổ sinh viên Hà Nội, không khí giao lưu cọ xát đỉnh cao, trụ rổ tiêu chuẩn thi đấu.",
    "phone": "0945889922",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.001,
    "longitude": 105.8425,
    "ratingAvg": 4.8,
    "reviewCount": 55,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 95,
    "ownerId": 2,
    "sportId": 5,
    "name": "Sân Bóng Rổ Nhà Thi Đấu Thanh Xuân",
    "slug": "san-bong-ro-ntd-thanh-xuan",
    "address": "166 Khuất Duy Tiến, Nhân Chính",
    "district": "Thanh Xuân",
    "city": "Hà Nội",
    "description": "Nhà thi đấu đa năng quận Thanh Xuân, sàn gỗ Maple có điều hòa trung tâm, bảng điện tử full chức năng.",
    "phone": "0919223366",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 20.998,
    "longitude": 105.799,
    "ratingAvg": 4.9,
    "reviewCount": 52,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 96,
    "ownerId": 3,
    "sportId": 5,
    "name": "Sân Bóng Rổ THPT Chuyên Hà Nội - Amsterdam",
    "slug": "san-bong-ro-ams-cau-giay",
    "address": "1 Hoàng Minh Giám, Trung Hòa",
    "district": "Cầu Giấy",
    "city": "Hà Nội",
    "description": "Cụm sân bóng rổ trường Ams nổi tiếng, mặt sân Acrylic màu xanh bắt mắt, cộng đồng bóng rổ tài năng.",
    "phone": "0981992244",
    "openTime": "06:00",
    "closeTime": "21:30",
    "latitude": 21.0095,
    "longitude": 105.7975,
    "ratingAvg": 4.9,
    "reviewCount": 65,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 97,
    "ownerId": 2,
    "sportId": 5,
    "name": "Sân Bóng Rổ KĐT Linh Đàm Court",
    "slug": "san-bong-ro-linh-dam-hoang-mai",
    "address": "Bán Đảo Linh Đàm, Hoàng Liệt",
    "district": "Hoàng Mai",
    "city": "Hà Nội",
    "description": "Sân bóng rổ công cộng có thu phí quản lý, không gian thoáng mát quanh hồ nước, nhiều giải 3x3 đường phố.",
    "phone": "0967332211",
    "openTime": "05:30",
    "closeTime": "22:30",
    "latitude": 20.968,
    "longitude": 105.8305,
    "ratingAvg": 4.6,
    "reviewCount": 33,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 98,
    "ownerId": 3,
    "sportId": 5,
    "name": "Sân Bóng Rổ Nhà Thi Đấu Hoàng Mai",
    "slug": "san-bong-ro-ntd-hoang-mai",
    "address": "104 Định Công, Phương Liệt",
    "district": "Hoàng Mai",
    "city": "Hà Nội",
    "description": "Sân bóng rổ trong nhà trần cao, sàn cao su giảm chấn, dịch vụ tắm nóng lạnh và giữ xe cẩn thận.",
    "phone": "0928445577",
    "openTime": "06:00",
    "closeTime": "22:00",
    "latitude": 20.989,
    "longitude": 105.841,
    "ratingAvg": 4.7,
    "reviewCount": 39,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 99,
    "ownerId": 2,
    "sportId": 5,
    "name": "Sân Bóng Rổ TT Thể Thao Hà Đông",
    "slug": "san-bong-ro-tt-the-thao-ha-dong",
    "address": "Tô Hiệu, Hà Cầu",
    "district": "Hà Đông",
    "city": "Hà Nội",
    "description": "Cụm 3 sân bóng rổ ngoài trời mặt sân sơn sần chống trơn, đèn pha led công suất lớn chơi đêm đã mắt.",
    "phone": "0972118833",
    "openTime": "05:30",
    "closeTime": "22:30",
    "latitude": 20.969,
    "longitude": 105.778,
    "ratingAvg": 4.6,
    "reviewCount": 32,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  },
  {
    "id": 100,
    "ownerId": 3,
    "sportId": 5,
    "name": "Vinhomes Riverside Basketball Club",
    "slug": "vinhomes-riverside-basketball-club",
    "address": "Việt Hưng, Long Biên",
    "district": "Long Biên",
    "city": "Hà Nội",
    "description": "Sân bóng rổ cao cấp phong cách resort sinh thái, trang thiết bị Spalding nhập khẩu, quầy cafe sang trọng.",
    "phone": "0935889900",
    "openTime": "06:00",
    "closeTime": "22:30",
    "latitude": 21.0535,
    "longitude": 105.9095,
    "ratingAvg": 5,
    "reviewCount": 68,
    "status": "APPROVED",
    "facilityIds": [
      1,
      2,
      3,
      4,
      5
    ]
  }
],
  courts: [
  {
    "id": 1,
    "venueId": 1,
    "name": "Sân 1 (VIP - Mái che)",
    "courtType": "Thảm Cushion chuyên dụng",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 1,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 1,
        "courtId": 1,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 150000,
        "isPeak": false
      },
      {
        "id": 2,
        "courtId": 1,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 220000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 2,
    "venueId": 1,
    "name": "Sân 2 (Mái che)",
    "courtType": "Thảm Cushion chuyên dụng",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 2,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 3,
        "courtId": 2,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 140000,
        "isPeak": false
      },
      {
        "id": 4,
        "courtId": 2,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 210000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 3,
    "venueId": 1,
    "name": "Sân 3 (Ngoài trời)",
    "courtType": "Mặt sơn Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 3,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 5,
        "courtId": 3,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 120000,
        "isPeak": false
      },
      {
        "id": 6,
        "courtId": 3,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 180000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 4,
    "venueId": 2,
    "name": "Sân 1 (Trong nhà)",
    "courtType": "Sàn chống trượt",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 4,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 7,
        "courtId": 4,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 160000,
        "isPeak": false
      },
      {
        "id": 8,
        "courtId": 4,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 230000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 5,
    "venueId": 2,
    "name": "Sân 2 (Trong nhà)",
    "courtType": "Sàn chống trượt",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 5,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 9,
        "courtId": 5,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 160000,
        "isPeak": false
      },
      {
        "id": 10,
        "courtId": 5,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 230000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 6,
    "venueId": 3,
    "name": "Sân MD 1 (Mái che)",
    "courtType": "Thảm Cushion",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 6,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 11,
        "courtId": 6,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 150000,
        "isPeak": false
      },
      {
        "id": 12,
        "courtId": 6,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 210000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 7,
    "venueId": 3,
    "name": "Sân MD 2 (Ngoài trời)",
    "courtType": "Sơn Acrylic 7 lớp",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 7,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 13,
        "courtId": 7,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 120000,
        "isPeak": false
      },
      {
        "id": 14,
        "courtId": 7,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 170000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 8,
    "venueId": 4,
    "name": "Court 1 (Lake View VIP)",
    "courtType": "Cushion PPA 8 lớp",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 8,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 15,
        "courtId": 8,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 190000,
        "isPeak": false
      },
      {
        "id": 16,
        "courtId": 8,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 280000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 9,
    "venueId": 4,
    "name": "Court 2 (Lake View VIP)",
    "courtType": "Cushion PPA 8 lớp",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 9,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 17,
        "courtId": 9,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 190000,
        "isPeak": false
      },
      {
        "id": 18,
        "courtId": 9,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 280000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 10,
    "venueId": 5,
    "name": "Sân BK1 (Mái che)",
    "courtType": "Thảm Cushion",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 10,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 19,
        "courtId": 10,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 140000,
        "isPeak": false
      },
      {
        "id": 20,
        "courtId": 10,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 200000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 11,
    "venueId": 5,
    "name": "Sân BK2 (Mái che)",
    "courtType": "Thảm Cushion",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 11,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 21,
        "courtId": 11,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 140000,
        "isPeak": false
      },
      {
        "id": 22,
        "courtId": 11,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 200000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 12,
    "venueId": 6,
    "name": "Sân R1 (Trong nhà)",
    "courtType": "Thảm Cushion Pro",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 12,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 23,
        "courtId": 12,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 130000,
        "isPeak": false
      },
      {
        "id": 24,
        "courtId": 12,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 190000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 13,
    "venueId": 6,
    "name": "Sân R2 (VIP)",
    "courtType": "Thảm Cushion Pro",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 13,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 25,
        "courtId": 13,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 150000,
        "isPeak": false
      },
      {
        "id": 26,
        "courtId": 13,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 220000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 14,
    "venueId": 7,
    "name": "Sân D7-1",
    "courtType": "Cushion 7 lớp",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 14,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 27,
        "courtId": 14,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 150000,
        "isPeak": false
      },
      {
        "id": 28,
        "courtId": 14,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 220000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 15,
    "venueId": 7,
    "name": "Sân D7-2",
    "courtType": "Cushion 7 lớp",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 15,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 29,
        "courtId": 15,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 150000,
        "isPeak": false
      },
      {
        "id": 30,
        "courtId": 15,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 220000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 16,
    "venueId": 8,
    "name": "Sân VIP 1",
    "courtType": "Thảm Cushion cao cấp",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 16,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 31,
        "courtId": 16,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 160000,
        "isPeak": false
      },
      {
        "id": 32,
        "courtId": 16,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 240000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 17,
    "venueId": 8,
    "name": "Sân VIP 2",
    "courtType": "Thảm Cushion cao cấp",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 17,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 33,
        "courtId": 17,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 160000,
        "isPeak": false
      },
      {
        "id": 34,
        "courtId": 17,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 240000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 18,
    "venueId": 9,
    "name": "Sân Keng 1",
    "courtType": "Acrylic chống lóa",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 18,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 35,
        "courtId": 18,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 170000,
        "isPeak": false
      },
      {
        "id": 36,
        "courtId": 18,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 250000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 19,
    "venueId": 9,
    "name": "Sân Keng 2",
    "courtType": "Acrylic chống lóa",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 19,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 37,
        "courtId": 19,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 170000,
        "isPeak": false
      },
      {
        "id": 38,
        "courtId": 19,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 250000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 20,
    "venueId": 10,
    "name": "Sân TL-A",
    "courtType": "Sàn cao su giảm chấn",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 20,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 39,
        "courtId": 20,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 140000,
        "isPeak": false
      },
      {
        "id": 40,
        "courtId": 20,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 200000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 21,
    "venueId": 10,
    "name": "Sân TL-B",
    "courtType": "Sàn cao su giảm chấn",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 21,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 41,
        "courtId": 21,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 140000,
        "isPeak": false
      },
      {
        "id": 42,
        "courtId": 21,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 200000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 22,
    "venueId": 11,
    "name": "Sân TX 1",
    "courtType": "Cushion USAPA",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 22,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 43,
        "courtId": 22,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 140000,
        "isPeak": false
      },
      {
        "id": 44,
        "courtId": 22,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 210000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 23,
    "venueId": 11,
    "name": "Sân TX 2",
    "courtType": "Cushion USAPA",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 23,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 45,
        "courtId": 23,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 140000,
        "isPeak": false
      },
      {
        "id": 46,
        "courtId": 23,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 210000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 24,
    "venueId": 12,
    "name": "Sân Eco 1",
    "courtType": "Acrylic 8 lớp",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 24,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 47,
        "courtId": 24,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 150000,
        "isPeak": false
      },
      {
        "id": 48,
        "courtId": 24,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 220000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 25,
    "venueId": 12,
    "name": "Sân Eco 2",
    "courtType": "Acrylic 8 lớp",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 25,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 49,
        "courtId": 25,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 120000,
        "isPeak": false
      },
      {
        "id": 50,
        "courtId": 25,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 180000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 26,
    "venueId": 13,
    "name": "Gamuda Court 1",
    "courtType": "Thảm Cushion US Open",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 26,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 51,
        "courtId": 26,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 160000,
        "isPeak": false
      },
      {
        "id": 52,
        "courtId": 26,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 240000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 27,
    "venueId": 13,
    "name": "Gamuda Court 2",
    "courtType": "Thảm Cushion US Open",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 27,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 53,
        "courtId": 27,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 130000,
        "isPeak": false
      },
      {
        "id": 54,
        "courtId": 27,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 190000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 28,
    "venueId": 14,
    "name": "Riverside Court A",
    "courtType": "Cushion Pro Tournament",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 28,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 55,
        "courtId": 28,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 180000,
        "isPeak": false
      },
      {
        "id": 56,
        "courtId": 28,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 260000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 29,
    "venueId": 14,
    "name": "Riverside Court B",
    "courtType": "Cushion Pro Tournament",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 29,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 57,
        "courtId": 29,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 180000,
        "isPeak": false
      },
      {
        "id": 58,
        "courtId": 29,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 260000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 30,
    "venueId": 15,
    "name": "Sân AK 1",
    "courtType": "Mặt sân Acrylic",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 30,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 59,
        "courtId": 30,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 120000,
        "isPeak": false
      },
      {
        "id": 60,
        "courtId": 30,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 180000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 31,
    "venueId": 15,
    "name": "Sân AK 2",
    "courtType": "Mặt sân Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 31,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 61,
        "courtId": 31,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 100000,
        "isPeak": false
      },
      {
        "id": 62,
        "courtId": 31,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 150000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 32,
    "venueId": 16,
    "name": "Sân CV 1",
    "courtType": "Thảm Cushion cao cấp",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 32,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 63,
        "courtId": 32,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 150000,
        "isPeak": false
      },
      {
        "id": 64,
        "courtId": 32,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 220000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 33,
    "venueId": 16,
    "name": "Sân CV 2",
    "courtType": "Thảm Cushion cao cấp",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 33,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 65,
        "courtId": 33,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 150000,
        "isPeak": false
      },
      {
        "id": 66,
        "courtId": 33,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 220000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 34,
    "venueId": 17,
    "name": "Ocean Court 1",
    "courtType": "Mặt sơn Acrylic",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 34,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 67,
        "courtId": 34,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 150000,
        "isPeak": false
      },
      {
        "id": 68,
        "courtId": 34,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 220000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 35,
    "venueId": 17,
    "name": "Ocean Court 2",
    "courtType": "Mặt sơn Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 35,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 69,
        "courtId": 35,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 120000,
        "isPeak": false
      },
      {
        "id": 70,
        "courtId": 35,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 170000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 36,
    "venueId": 18,
    "name": "Sân Đảo Ngọc 1",
    "courtType": "Cushion 7 lớp",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 36,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 71,
        "courtId": 36,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 170000,
        "isPeak": false
      },
      {
        "id": 72,
        "courtId": 36,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 250000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 37,
    "venueId": 18,
    "name": "Sân Đảo Ngọc 2",
    "courtType": "Cushion 7 lớp",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 37,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 73,
        "courtId": 37,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 170000,
        "isPeak": false
      },
      {
        "id": 74,
        "courtId": 37,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 250000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 38,
    "venueId": 19,
    "name": "Smart Court 1",
    "courtType": "Acrylic tiêu chuẩn US",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 38,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 75,
        "courtId": 38,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 150000,
        "isPeak": false
      },
      {
        "id": 76,
        "courtId": 38,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 220000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 39,
    "venueId": 19,
    "name": "Smart Court 2",
    "courtType": "Acrylic tiêu chuẩn US",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 39,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 77,
        "courtId": 39,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 120000,
        "isPeak": false
      },
      {
        "id": 78,
        "courtId": 39,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 180000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 40,
    "venueId": 20,
    "name": "Ciputra P1",
    "courtType": "Cushion Pro cao cấp",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 40,
        "imageUrl": "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 79,
        "courtId": 40,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 180000,
        "isPeak": false
      },
      {
        "id": 80,
        "courtId": 40,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 260000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 41,
    "venueId": 20,
    "name": "Ciputra P2",
    "courtType": "Cushion Pro cao cấp",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 41,
        "imageUrl": "https://images.unsplash.com/photo-1599474924187-334a4ae5bd3c?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 81,
        "courtId": 41,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 180000,
        "isPeak": false
      },
      {
        "id": 82,
        "courtId": 41,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 260000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 42,
    "venueId": 21,
    "name": "Sân A1 (Thảm Taraflex Đỏ)",
    "courtType": "Taraflex 4.5mm",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 42,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 83,
        "courtId": 42,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 110000,
        "isPeak": false
      },
      {
        "id": 84,
        "courtId": 42,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 160000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 43,
    "venueId": 21,
    "name": "Sân A2 (Thảm Taraflex Xanh)",
    "courtType": "Taraflex 4.5mm",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 43,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 85,
        "courtId": 43,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 110000,
        "isPeak": false
      },
      {
        "id": 86,
        "courtId": 43,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 160000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 44,
    "venueId": 22,
    "name": "Sân 1",
    "courtType": "Thảm PVC tiêu chuẩn",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 44,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 87,
        "courtId": 44,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 90000,
        "isPeak": false
      },
      {
        "id": 88,
        "courtId": 44,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 130000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 45,
    "venueId": 22,
    "name": "Sân 2",
    "courtType": "Thảm PVC tiêu chuẩn",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 45,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 89,
        "courtId": 45,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 90000,
        "isPeak": false
      },
      {
        "id": 90,
        "courtId": 45,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 130000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 46,
    "venueId": 23,
    "name": "Sân T1 (Thi đấu)",
    "courtType": "Taraflex 6mm",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 46,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 91,
        "courtId": 46,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 130000,
        "isPeak": false
      },
      {
        "id": 92,
        "courtId": 46,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 190000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 47,
    "venueId": 23,
    "name": "Sân T2 (Thi đấu)",
    "courtType": "Taraflex 6mm",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 47,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 93,
        "courtId": 47,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 130000,
        "isPeak": false
      },
      {
        "id": 94,
        "courtId": 47,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 190000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 48,
    "venueId": 24,
    "name": "Sân Yonex 1 (VIP)",
    "courtType": "Thảm Yonex BWF",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 48,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 95,
        "courtId": 48,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 150000,
        "isPeak": false
      },
      {
        "id": 96,
        "courtId": 48,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 220000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 49,
    "venueId": 24,
    "name": "Sân Yonex 2 (VIP)",
    "courtType": "Thảm Yonex BWF",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 49,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 97,
        "courtId": 49,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 150000,
        "isPeak": false
      },
      {
        "id": 98,
        "courtId": 49,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 220000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 50,
    "venueId": 25,
    "name": "Sân ĐL 1",
    "courtType": "Taraflex 4.5mm",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 50,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 99,
        "courtId": 50,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 95000,
        "isPeak": false
      },
      {
        "id": 100,
        "courtId": 50,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 145000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 51,
    "venueId": 25,
    "name": "Sân ĐL 2",
    "courtType": "Taraflex 4.5mm",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 51,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 101,
        "courtId": 51,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 95000,
        "isPeak": false
      },
      {
        "id": 102,
        "courtId": 51,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 145000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 52,
    "venueId": 26,
    "name": "Sân SP 1",
    "courtType": "Thảm Taraflex",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 52,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 103,
        "courtId": 52,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 100000,
        "isPeak": false
      },
      {
        "id": 104,
        "courtId": 52,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 150000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 53,
    "venueId": 26,
    "name": "Sân SP 2",
    "courtType": "Thảm Taraflex",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 53,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 105,
        "courtId": 53,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 100000,
        "isPeak": false
      },
      {
        "id": 106,
        "courtId": 53,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 150000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 54,
    "venueId": 27,
    "name": "Victor 1",
    "courtType": "Thảm Victor Pro",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 54,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 107,
        "courtId": 54,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 110000,
        "isPeak": false
      },
      {
        "id": 108,
        "courtId": 54,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 160000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 55,
    "venueId": 27,
    "name": "Victor 2",
    "courtType": "Thảm Victor Pro",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 55,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 109,
        "courtId": 55,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 110000,
        "isPeak": false
      },
      {
        "id": 110,
        "courtId": 55,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 160000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 56,
    "venueId": 28,
    "name": "Sân CG 1",
    "courtType": "Taraflex 6mm Quốc Gia",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 56,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 111,
        "courtId": 56,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 120000,
        "isPeak": false
      },
      {
        "id": 112,
        "courtId": 56,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 180000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 57,
    "venueId": 28,
    "name": "Sân CG 2",
    "courtType": "Taraflex 6mm Quốc Gia",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 57,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 113,
        "courtId": 57,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 120000,
        "isPeak": false
      },
      {
        "id": 114,
        "courtId": 57,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 180000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 58,
    "venueId": 29,
    "name": "Sân Olympic 1",
    "courtType": "Thảm Yonex BWF Tour",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 58,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 115,
        "courtId": 58,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 140000,
        "isPeak": false
      },
      {
        "id": 116,
        "courtId": 58,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 200000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 59,
    "venueId": 29,
    "name": "Sân Olympic 2",
    "courtType": "Thảm Yonex BWF Tour",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 59,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 117,
        "courtId": 59,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 140000,
        "isPeak": false
      },
      {
        "id": 118,
        "courtId": 59,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 200000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 60,
    "venueId": 30,
    "name": "Sân BC 1",
    "courtType": "Thảm PVC chất lượng",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 60,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 119,
        "courtId": 60,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 95000,
        "isPeak": false
      },
      {
        "id": 120,
        "courtId": 60,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 140000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 61,
    "venueId": 30,
    "name": "Sân BC 2",
    "courtType": "Thảm PVC chất lượng",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 61,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 121,
        "courtId": 61,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 95000,
        "isPeak": false
      },
      {
        "id": 122,
        "courtId": 61,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 140000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 62,
    "venueId": 31,
    "name": "FTU Court 1",
    "courtType": "Thảm Taraflex 4.5mm",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 62,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 123,
        "courtId": 62,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 110000,
        "isPeak": false
      },
      {
        "id": 124,
        "courtId": 62,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 160000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 63,
    "venueId": 31,
    "name": "FTU Court 2",
    "courtType": "Thảm Taraflex 4.5mm",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 63,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 125,
        "courtId": 63,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 110000,
        "isPeak": false
      },
      {
        "id": 126,
        "courtId": 63,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 160000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 64,
    "venueId": 32,
    "name": "Sân BĐ 1",
    "courtType": "Thảm Taraflex thi đấu",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 64,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 127,
        "courtId": 64,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 120000,
        "isPeak": false
      },
      {
        "id": 128,
        "courtId": 64,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 170000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 65,
    "venueId": 32,
    "name": "Sân BĐ 2",
    "courtType": "Thảm Taraflex thi đấu",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 65,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 129,
        "courtId": 65,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 120000,
        "isPeak": false
      },
      {
        "id": 130,
        "courtId": 65,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 170000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 66,
    "venueId": 33,
    "name": "Sân PX 1",
    "courtType": "Thảm PVC giảm chấn",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 66,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 131,
        "courtId": 66,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 90000,
        "isPeak": false
      },
      {
        "id": 132,
        "courtId": 66,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 130000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 67,
    "venueId": 33,
    "name": "Sân PX 2",
    "courtType": "Thảm PVC giảm chấn",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 67,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 133,
        "courtId": 67,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 90000,
        "isPeak": false
      },
      {
        "id": 134,
        "courtId": 67,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 130000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 68,
    "venueId": 34,
    "name": "Sân MK 1",
    "courtType": "Taraflex 5mm",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 68,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 135,
        "courtId": 68,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 110000,
        "isPeak": false
      },
      {
        "id": 136,
        "courtId": 68,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 160000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 69,
    "venueId": 34,
    "name": "Sân MK 2",
    "courtType": "Taraflex 5mm",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 69,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 137,
        "courtId": 69,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 110000,
        "isPeak": false
      },
      {
        "id": 138,
        "courtId": 69,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 160000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 70,
    "venueId": 35,
    "name": "Sân BK-CL1",
    "courtType": "Taraflex BWF",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 70,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 139,
        "courtId": 70,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 100000,
        "isPeak": false
      },
      {
        "id": 140,
        "courtId": 70,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 150000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 71,
    "venueId": 35,
    "name": "Sân BK-CL2",
    "courtType": "Taraflex BWF",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 71,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 141,
        "courtId": 71,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 100000,
        "isPeak": false
      },
      {
        "id": 142,
        "courtId": 71,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 150000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 72,
    "venueId": 36,
    "name": "Sân ĐC 1",
    "courtType": "Thảm PVC cao cấp",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 72,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 143,
        "courtId": 72,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 95000,
        "isPeak": false
      },
      {
        "id": 144,
        "courtId": 72,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 140000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 73,
    "venueId": 36,
    "name": "Sân ĐC 2",
    "courtType": "Thảm PVC cao cấp",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 73,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 145,
        "courtId": 73,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 95000,
        "isPeak": false
      },
      {
        "id": 146,
        "courtId": 73,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 140000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 74,
    "venueId": 37,
    "name": "Sân HĐ 1",
    "courtType": "Taraflex 5mm",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 74,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 147,
        "courtId": 74,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 105000,
        "isPeak": false
      },
      {
        "id": 148,
        "courtId": 74,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 155000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 75,
    "venueId": 37,
    "name": "Sân HĐ 2",
    "courtType": "Taraflex 5mm",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 75,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 149,
        "courtId": 75,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 105000,
        "isPeak": false
      },
      {
        "id": 150,
        "courtId": 75,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 155000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 76,
    "venueId": 38,
    "name": "Sân VQ 1",
    "courtType": "Taraflex Red Edition",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 76,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 151,
        "courtId": 76,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 110000,
        "isPeak": false
      },
      {
        "id": 152,
        "courtId": 76,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 160000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 77,
    "venueId": 38,
    "name": "Sân VQ 2",
    "courtType": "Taraflex Red Edition",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 77,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 153,
        "courtId": 77,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 110000,
        "isPeak": false
      },
      {
        "id": 154,
        "courtId": 77,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 160000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 78,
    "venueId": 39,
    "name": "Sân BĐ-LB 1",
    "courtType": "Thảm PVC chuẩn",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 78,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 155,
        "courtId": 78,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 95000,
        "isPeak": false
      },
      {
        "id": 156,
        "courtId": 78,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 145000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 79,
    "venueId": 39,
    "name": "Sân BĐ-LB 2",
    "courtType": "Thảm PVC chuẩn",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 79,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 157,
        "courtId": 79,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 95000,
        "isPeak": false
      },
      {
        "id": 158,
        "courtId": 79,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 145000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 80,
    "venueId": 40,
    "name": "Sân TB 1",
    "courtType": "Taraflex 6mm",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 80,
        "imageUrl": "https://images.unsplash.com/photo-1613918431703-aa50889e3be9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 159,
        "courtId": 80,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 115000,
        "isPeak": false
      },
      {
        "id": 160,
        "courtId": 80,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 165000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 81,
    "venueId": 40,
    "name": "Sân TB 2",
    "courtType": "Taraflex 6mm",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 81,
        "imageUrl": "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 161,
        "courtId": 81,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 115000,
        "isPeak": false
      },
      {
        "id": 162,
        "courtId": 81,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 165000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 82,
    "venueId": 41,
    "name": "Sân 7 người số 1",
    "courtType": "Cỏ nhân tạo 50mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 82,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 163,
        "courtId": 82,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 350000,
        "isPeak": false
      },
      {
        "id": 164,
        "courtId": 82,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 600000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 83,
    "venueId": 41,
    "name": "Sân 5 người số 1",
    "courtType": "Cỏ nhân tạo 40mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 83,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 165,
        "courtId": 83,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 250000,
        "isPeak": false
      },
      {
        "id": 166,
        "courtId": 83,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 400000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 84,
    "venueId": 42,
    "name": "Sân C (7 người)",
    "courtType": "Cỏ nhân tạo FIFA",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 84,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 167,
        "courtId": 84,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 380000,
        "isPeak": false
      },
      {
        "id": 168,
        "courtId": 84,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 650000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 85,
    "venueId": 42,
    "name": "Sân A (5 người)",
    "courtType": "Cỏ nhân tạo FIFA",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 85,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 169,
        "courtId": 85,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 280000,
        "isPeak": false
      },
      {
        "id": 170,
        "courtId": 85,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 450000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 86,
    "venueId": 43,
    "name": "Sân 1 (5 người)",
    "courtType": "Cỏ nhân tạo 30mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 86,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 171,
        "courtId": 86,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 220000,
        "isPeak": false
      },
      {
        "id": 172,
        "courtId": 86,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 350000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 87,
    "venueId": 43,
    "name": "Sân 2 (5 người)",
    "courtType": "Cỏ nhân tạo 30mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 87,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 173,
        "courtId": 87,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 220000,
        "isPeak": false
      },
      {
        "id": 174,
        "courtId": 87,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 350000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 88,
    "venueId": 44,
    "name": "Sân 1 (7 người)",
    "courtType": "Cỏ nhân tạo 50mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 88,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 175,
        "courtId": 88,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 330000,
        "isPeak": false
      },
      {
        "id": 176,
        "courtId": 88,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 550000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 89,
    "venueId": 44,
    "name": "Sân 2 (7 người)",
    "courtType": "Cỏ nhân tạo 50mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 89,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 177,
        "courtId": 89,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 330000,
        "isPeak": false
      },
      {
        "id": 178,
        "courtId": 89,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 550000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 90,
    "venueId": 45,
    "name": "Sân ĐH 1 (7 người)",
    "courtType": "Cỏ kim cương 50mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 90,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 179,
        "courtId": 90,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 350000,
        "isPeak": false
      },
      {
        "id": 180,
        "courtId": 90,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 600000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 91,
    "venueId": 45,
    "name": "Sân ĐH 2 (7 người)",
    "courtType": "Cỏ kim cương 50mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 91,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 181,
        "courtId": 91,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 350000,
        "isPeak": false
      },
      {
        "id": 182,
        "courtId": 91,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 600000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 92,
    "venueId": 46,
    "name": "Sân Thủy Lợi 1 (7 người)",
    "courtType": "Cỏ nhân tạo 50mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 92,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 183,
        "courtId": 92,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 350000,
        "isPeak": false
      },
      {
        "id": 184,
        "courtId": 92,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 580000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 93,
    "venueId": 46,
    "name": "Sân Thủy Lợi 2 (7 người)",
    "courtType": "Cỏ nhân tạo 50mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 93,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 185,
        "courtId": 93,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 350000,
        "isPeak": false
      },
      {
        "id": 186,
        "courtId": 93,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 580000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 94,
    "venueId": 47,
    "name": "Sân Mễ Trì A",
    "courtType": "Cỏ nhân tạo FIFA",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 94,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 187,
        "courtId": 94,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 320000,
        "isPeak": false
      },
      {
        "id": 188,
        "courtId": 94,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 530000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 95,
    "venueId": 47,
    "name": "Sân Mễ Trì B",
    "courtType": "Cỏ nhân tạo FIFA",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 95,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 189,
        "courtId": 95,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 320000,
        "isPeak": false
      },
      {
        "id": 190,
        "courtId": 95,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 530000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 96,
    "venueId": 48,
    "name": "Sân DV 1 (7 người)",
    "courtType": "Cỏ nhân tạo 50mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 96,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 191,
        "courtId": 96,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 360000,
        "isPeak": false
      },
      {
        "id": 192,
        "courtId": 96,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 600000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 97,
    "venueId": 48,
    "name": "Sân DV 2 (7 người)",
    "courtType": "Cỏ nhân tạo 50mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 97,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 193,
        "courtId": 97,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 360000,
        "isPeak": false
      },
      {
        "id": 194,
        "courtId": 97,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 600000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 98,
    "venueId": 49,
    "name": "Sân TK 1",
    "courtType": "Cỏ nhân tạo 45mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 98,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 195,
        "courtId": 98,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 340000,
        "isPeak": false
      },
      {
        "id": 196,
        "courtId": 98,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 560000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 99,
    "venueId": 49,
    "name": "Sân TK 2",
    "courtType": "Cỏ nhân tạo 45mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 99,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 197,
        "courtId": 99,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 340000,
        "isPeak": false
      },
      {
        "id": 198,
        "courtId": 99,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 560000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 100,
    "venueId": 50,
    "name": "Sân Mic 1 (7 người)",
    "courtType": "Cỏ nhân tạo cao cấp",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 100,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 199,
        "courtId": 100,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 300000,
        "isPeak": false
      },
      {
        "id": 200,
        "courtId": 100,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 500000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 101,
    "venueId": 50,
    "name": "Sân Mic 2 (7 người)",
    "courtType": "Cỏ nhân tạo cao cấp",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 101,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 201,
        "courtId": 101,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 300000,
        "isPeak": false
      },
      {
        "id": 202,
        "courtId": 101,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 500000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 102,
    "venueId": 51,
    "name": "Sân CN 1 (7 người)",
    "courtType": "Cỏ nhân tạo 40mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 102,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 203,
        "courtId": 102,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 300000,
        "isPeak": false
      },
      {
        "id": 204,
        "courtId": 102,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 500000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 103,
    "venueId": 51,
    "name": "Sân CN 2 (7 người)",
    "courtType": "Cỏ nhân tạo 40mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 103,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 205,
        "courtId": 103,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 300000,
        "isPeak": false
      },
      {
        "id": 206,
        "courtId": 103,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 500000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 104,
    "venueId": 52,
    "name": "Sân CS 1 (7 người)",
    "courtType": "Cỏ nhân tạo FIFA",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 104,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 207,
        "courtId": 104,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 320000,
        "isPeak": false
      },
      {
        "id": 208,
        "courtId": 104,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 520000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 105,
    "venueId": 52,
    "name": "Sân CS 2 (7 người)",
    "courtType": "Cỏ nhân tạo FIFA",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 105,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 209,
        "courtId": 105,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 320000,
        "isPeak": false
      },
      {
        "id": 210,
        "courtId": 105,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 520000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 106,
    "venueId": 53,
    "name": "Sân Sông Hồng 1",
    "courtType": "Cỏ nhân tạo 50mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 106,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 211,
        "courtId": 106,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 330000,
        "isPeak": false
      },
      {
        "id": 212,
        "courtId": 106,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 550000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 107,
    "venueId": 53,
    "name": "Sân Sông Hồng 2",
    "courtType": "Cỏ nhân tạo 50mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 107,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 213,
        "courtId": 107,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 330000,
        "isPeak": false
      },
      {
        "id": 214,
        "courtId": 107,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 550000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 108,
    "venueId": 54,
    "name": "Sân Nhật Chiêu 1",
    "courtType": "Cỏ nhân tạo kim cương",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 108,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 215,
        "courtId": 108,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 360000,
        "isPeak": false
      },
      {
        "id": 216,
        "courtId": 108,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 620000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 109,
    "venueId": 54,
    "name": "Sân Nhật Chiêu 2",
    "courtType": "Cỏ nhân tạo kim cương",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 109,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 217,
        "courtId": 109,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 360000,
        "isPeak": false
      },
      {
        "id": 218,
        "courtId": 109,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 620000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 110,
    "venueId": 55,
    "name": "Sân AD 1",
    "courtType": "Cỏ nhân tạo 45mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 110,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 219,
        "courtId": 110,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 320000,
        "isPeak": false
      },
      {
        "id": 220,
        "courtId": 110,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 520000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 111,
    "venueId": 55,
    "name": "Sân AD 2",
    "courtType": "Cỏ nhân tạo 45mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 111,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 221,
        "courtId": 111,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 320000,
        "isPeak": false
      },
      {
        "id": 222,
        "courtId": 111,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 520000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 112,
    "venueId": 56,
    "name": "Sân Times 1 (7 người)",
    "courtType": "Cỏ nhân tạo 50mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 112,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 223,
        "courtId": 112,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 350000,
        "isPeak": false
      },
      {
        "id": 224,
        "courtId": 112,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 580000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 113,
    "venueId": 56,
    "name": "Sân Times 2 (7 người)",
    "courtType": "Cỏ nhân tạo 50mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 113,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 225,
        "courtId": 113,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 350000,
        "isPeak": false
      },
      {
        "id": 226,
        "courtId": 113,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 580000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 114,
    "venueId": 57,
    "name": "Sân Y Hà Nội 1",
    "courtType": "Cỏ nhân tạo FIFA",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 114,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 227,
        "courtId": 114,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 350000,
        "isPeak": false
      },
      {
        "id": 228,
        "courtId": 114,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 600000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 115,
    "venueId": 57,
    "name": "Sân Y Hà Nội 2",
    "courtType": "Cỏ nhân tạo FIFA",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 115,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 229,
        "courtId": 115,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 350000,
        "isPeak": false
      },
      {
        "id": 230,
        "courtId": 115,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 600000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 116,
    "venueId": 58,
    "name": "Sân KG 1",
    "courtType": "Cỏ nhân tạo 40mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 116,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 231,
        "courtId": 116,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 300000,
        "isPeak": false
      },
      {
        "id": 232,
        "courtId": 116,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 500000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 117,
    "venueId": 58,
    "name": "Sân KG 2",
    "courtType": "Cỏ nhân tạo 40mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 117,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 233,
        "courtId": 117,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 300000,
        "isPeak": false
      },
      {
        "id": 234,
        "courtId": 117,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 500000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 118,
    "venueId": 59,
    "name": "Sân TT 1 (7 người)",
    "courtType": "Cỏ nhân tạo 50mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 118,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 235,
        "courtId": 118,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 320000,
        "isPeak": false
      },
      {
        "id": 236,
        "courtId": 118,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 540000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 119,
    "venueId": 59,
    "name": "Sân TT 2 (7 người)",
    "courtType": "Cỏ nhân tạo 50mm",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 119,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 237,
        "courtId": 119,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 320000,
        "isPeak": false
      },
      {
        "id": 238,
        "courtId": 119,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 540000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 120,
    "venueId": 60,
    "name": "Sân Sài Đồng 1",
    "courtType": "Cỏ nhân tạo kim cương",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 120,
        "imageUrl": "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 239,
        "courtId": 120,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 330000,
        "isPeak": false
      },
      {
        "id": 240,
        "courtId": 120,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 550000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 121,
    "venueId": 60,
    "name": "Sân Sài Đồng 2",
    "courtType": "Cỏ nhân tạo kim cương",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 121,
        "imageUrl": "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 241,
        "courtId": 121,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 330000,
        "isPeak": false
      },
      {
        "id": 242,
        "courtId": 121,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 550000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 122,
    "venueId": 61,
    "name": "Sân Trung Tâm A1 (Mái che)",
    "courtType": "Hard Court US Open",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 122,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 243,
        "courtId": 122,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 250000,
        "isPeak": false
      },
      {
        "id": 244,
        "courtId": 122,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 380000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 123,
    "venueId": 61,
    "name": "Sân B1 (Ngoài trời)",
    "courtType": "Plexipave Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 123,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 245,
        "courtId": 123,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 190000,
        "isPeak": false
      },
      {
        "id": 246,
        "courtId": 123,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 300000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 124,
    "venueId": 62,
    "name": "Court T1 (River View)",
    "courtType": "Plexipave US Open",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 124,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 247,
        "courtId": 124,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 220000,
        "isPeak": false
      },
      {
        "id": 248,
        "courtId": 124,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 340000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 125,
    "venueId": 62,
    "name": "Court T3 (Trong nhà)",
    "courtType": "Hard Court Cushion",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 125,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 249,
        "courtId": 125,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 280000,
        "isPeak": false
      },
      {
        "id": 250,
        "courtId": 125,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 420000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 126,
    "venueId": 63,
    "name": "Sân DV-T1",
    "courtType": "Mặt cứng Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 126,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 251,
        "courtId": 126,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 200000,
        "isPeak": false
      },
      {
        "id": 252,
        "courtId": 126,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 320000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 127,
    "venueId": 63,
    "name": "Sân DV-T2",
    "courtType": "Mặt cứng Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 127,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 253,
        "courtId": 127,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 200000,
        "isPeak": false
      },
      {
        "id": 254,
        "courtId": 127,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 320000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 128,
    "venueId": 64,
    "name": "Sân QH 1 (Mái che)",
    "courtType": "Hard Court Cushion",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 128,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 255,
        "courtId": 128,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 240000,
        "isPeak": false
      },
      {
        "id": 256,
        "courtId": 128,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 360000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 129,
    "venueId": 64,
    "name": "Sân QH 2 (Mái che)",
    "courtType": "Hard Court Cushion",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 129,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 257,
        "courtId": 129,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 240000,
        "isPeak": false
      },
      {
        "id": 258,
        "courtId": 129,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 360000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 130,
    "venueId": 65,
    "name": "Thắng Lợi 1",
    "courtType": "Plexipave US Open",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 130,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 259,
        "courtId": 130,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 230000,
        "isPeak": false
      },
      {
        "id": 260,
        "courtId": 130,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 350000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 131,
    "venueId": 65,
    "name": "Thắng Lợi 2",
    "courtType": "Plexipave US Open",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 131,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 261,
        "courtId": 131,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 230000,
        "isPeak": false
      },
      {
        "id": 262,
        "courtId": 131,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 350000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 132,
    "venueId": 66,
    "name": "Sân CVN 1",
    "courtType": "Acrylic 7 lớp",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 132,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 263,
        "courtId": 132,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 200000,
        "isPeak": false
      },
      {
        "id": 264,
        "courtId": 132,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 310000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 133,
    "venueId": 66,
    "name": "Sân CVN 2",
    "courtType": "Acrylic 7 lớp",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 133,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 265,
        "courtId": 133,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 200000,
        "isPeak": false
      },
      {
        "id": 266,
        "courtId": 133,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 310000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 134,
    "venueId": 67,
    "name": "Ciputra T1",
    "courtType": "Plexicushion Tournament",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 134,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 267,
        "courtId": 134,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 260000,
        "isPeak": false
      },
      {
        "id": 268,
        "courtId": 134,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 400000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 135,
    "venueId": 67,
    "name": "Ciputra T2",
    "courtType": "Plexicushion Tournament",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 135,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 269,
        "courtId": 135,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 210000,
        "isPeak": false
      },
      {
        "id": 270,
        "courtId": 135,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 330000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 136,
    "venueId": 68,
    "name": "Mỹ Đình T1",
    "courtType": "Hard Court Australian Open",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 136,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 271,
        "courtId": 136,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 260000,
        "isPeak": false
      },
      {
        "id": 272,
        "courtId": 136,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 390000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 137,
    "venueId": 68,
    "name": "Mỹ Đình T2",
    "courtType": "Hard Court Australian Open",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 137,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 273,
        "courtId": 137,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 200000,
        "isPeak": false
      },
      {
        "id": 274,
        "courtId": 137,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 310000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 138,
    "venueId": 69,
    "name": "Sân Sông Đà 1",
    "courtType": "Acrylic tiêu chuẩn",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 138,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 275,
        "courtId": 138,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 210000,
        "isPeak": false
      },
      {
        "id": 276,
        "courtId": 138,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 320000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 139,
    "venueId": 69,
    "name": "Sân Sông Đà 2",
    "courtType": "Acrylic tiêu chuẩn",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 139,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 277,
        "courtId": 139,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 210000,
        "isPeak": false
      },
      {
        "id": 278,
        "courtId": 139,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 320000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 140,
    "venueId": 70,
    "name": "Sân TDTT 1",
    "courtType": "Mặt sân Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 140,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 279,
        "courtId": 140,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 180000,
        "isPeak": false
      },
      {
        "id": 280,
        "courtId": 140,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 280000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 141,
    "venueId": 70,
    "name": "Sân TDTT 2",
    "courtType": "Mặt sân Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 141,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 281,
        "courtId": 141,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 180000,
        "isPeak": false
      },
      {
        "id": 282,
        "courtId": 141,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 280000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 142,
    "venueId": 71,
    "name": "Sân BCA 1 (Mái che)",
    "courtType": "Hard Court Cushion",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 142,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 283,
        "courtId": 142,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 250000,
        "isPeak": false
      },
      {
        "id": 284,
        "courtId": 142,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 370000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 143,
    "venueId": 71,
    "name": "Sân BCA 2 (Mái che)",
    "courtType": "Hard Court Cushion",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 143,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 285,
        "courtId": 143,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 250000,
        "isPeak": false
      },
      {
        "id": 286,
        "courtId": 143,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 370000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 144,
    "venueId": 72,
    "name": "Sân BQP 1",
    "courtType": "Plexipave US Open",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 144,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 287,
        "courtId": 144,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 250000,
        "isPeak": false
      },
      {
        "id": 288,
        "courtId": 144,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 390000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 145,
    "venueId": 72,
    "name": "Sân BQP 2",
    "courtType": "Plexipave US Open",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 145,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 289,
        "courtId": 145,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 250000,
        "isPeak": false
      },
      {
        "id": 290,
        "courtId": 145,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 390000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 146,
    "venueId": 73,
    "name": "Sân Việt Xô 1",
    "courtType": "Acrylic 7 lớp",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 146,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 291,
        "courtId": 146,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 240000,
        "isPeak": false
      },
      {
        "id": 292,
        "courtId": 146,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 370000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 147,
    "venueId": 73,
    "name": "Sân Việt Xô 2",
    "courtType": "Acrylic 7 lớp",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 147,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 293,
        "courtId": 147,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 240000,
        "isPeak": false
      },
      {
        "id": 294,
        "courtId": 147,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 370000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 148,
    "venueId": 74,
    "name": "Sân Tuổi Trẻ 1",
    "courtType": "Hard Court Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 148,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 295,
        "courtId": 148,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 220000,
        "isPeak": false
      },
      {
        "id": 296,
        "courtId": 148,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 340000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 149,
    "venueId": 74,
    "name": "Sân Tuổi Trẻ 2",
    "courtType": "Hard Court Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 149,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 297,
        "courtId": 149,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 220000,
        "isPeak": false
      },
      {
        "id": 298,
        "courtId": 149,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 340000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 150,
    "venueId": 75,
    "name": "Sân Đống Đa 1",
    "courtType": "Acrylic tiêu chuẩn",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 150,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 299,
        "courtId": 150,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 210000,
        "isPeak": false
      },
      {
        "id": 300,
        "courtId": 150,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 330000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 151,
    "venueId": 75,
    "name": "Sân Đống Đa 2",
    "courtType": "Acrylic tiêu chuẩn",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 151,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 301,
        "courtId": 151,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 210000,
        "isPeak": false
      },
      {
        "id": 302,
        "courtId": 151,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 330000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 152,
    "venueId": 76,
    "name": "Sân Thủy Lợi T1 (Mái che)",
    "courtType": "Hard Court Cushion",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 152,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 303,
        "courtId": 152,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 250000,
        "isPeak": false
      },
      {
        "id": 304,
        "courtId": 152,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 380000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 153,
    "venueId": 76,
    "name": "Sân Thủy Lợi T2 (Mái che)",
    "courtType": "Hard Court Cushion",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 153,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 305,
        "courtId": 153,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 250000,
        "isPeak": false
      },
      {
        "id": 306,
        "courtId": 153,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 380000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 154,
    "venueId": 77,
    "name": "Sân BM 1",
    "courtType": "Mặt sân Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 154,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 307,
        "courtId": 154,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 200000,
        "isPeak": false
      },
      {
        "id": 308,
        "courtId": 154,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 310000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 155,
    "venueId": 77,
    "name": "Sân BM 2",
    "courtType": "Mặt sân Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 155,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 309,
        "courtId": 155,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 200000,
        "isPeak": false
      },
      {
        "id": 310,
        "courtId": 155,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 310000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 156,
    "venueId": 78,
    "name": "Sân TX-T1",
    "courtType": "Plexipave US Open",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 156,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 311,
        "courtId": 156,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 220000,
        "isPeak": false
      },
      {
        "id": 312,
        "courtId": 156,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 340000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 157,
    "venueId": 78,
    "name": "Sân TX-T2",
    "courtType": "Plexipave US Open",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 157,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 313,
        "courtId": 157,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 220000,
        "isPeak": false
      },
      {
        "id": 314,
        "courtId": 157,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 340000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 158,
    "venueId": 79,
    "name": "Sân HĐ-T1",
    "courtType": "Mặt cứng Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 158,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 315,
        "courtId": 158,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 200000,
        "isPeak": false
      },
      {
        "id": 316,
        "courtId": 158,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 310000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 159,
    "venueId": 79,
    "name": "Sân HĐ-T2",
    "courtType": "Mặt cứng Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 159,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 317,
        "courtId": 159,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 200000,
        "isPeak": false
      },
      {
        "id": 318,
        "courtId": 159,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 310000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 160,
    "venueId": 80,
    "name": "Linh Đàm T1",
    "courtType": "Plexipave Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 160,
        "imageUrl": "https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 319,
        "courtId": 160,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 210000,
        "isPeak": false
      },
      {
        "id": 320,
        "courtId": 160,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 320000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 161,
    "venueId": 80,
    "name": "Linh Đàm T2",
    "courtType": "Plexipave Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 161,
        "imageUrl": "https://images.unsplash.com/photo-1595435934249-5df7ed86e1c0?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 321,
        "courtId": 161,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 210000,
        "isPeak": false
      },
      {
        "id": 322,
        "courtId": 161,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 320000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 162,
    "venueId": 81,
    "name": "Sân FIBA 1 (Full Court 5x5)",
    "courtType": "Sàn gỗ Maple FIBA",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 162,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 323,
        "courtId": 162,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 350000,
        "isPeak": false
      },
      {
        "id": 324,
        "courtId": 162,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 550000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 163,
    "venueId": 81,
    "name": "Sân Half-Court 3x3",
    "courtType": "Sàn gỗ Maple FIBA",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 163,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 325,
        "courtId": 163,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 200000,
        "isPeak": false
      },
      {
        "id": 326,
        "courtId": 163,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 320000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 164,
    "venueId": 82,
    "name": "Sân Streetball 1 (5x5)",
    "courtType": "Mặt sơn Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 164,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 327,
        "courtId": 164,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 220000,
        "isPeak": false
      },
      {
        "id": 328,
        "courtId": 164,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 350000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 165,
    "venueId": 82,
    "name": "Sân 3x3 Số 1",
    "courtType": "Mặt sơn Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 165,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 329,
        "courtId": 165,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 140000,
        "isPeak": false
      },
      {
        "id": 330,
        "courtId": 165,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 220000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 166,
    "venueId": 83,
    "name": "Sân Gỗ Mỹ Đình 1",
    "courtType": "Sàn gỗ chuyên dụng",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 166,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 331,
        "courtId": 166,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 340000,
        "isPeak": false
      },
      {
        "id": 332,
        "courtId": 166,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 530000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 167,
    "venueId": 83,
    "name": "Sân Gỗ Mỹ Đình 2",
    "courtType": "Sàn gỗ chuyên dụng",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 167,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 333,
        "courtId": 167,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 340000,
        "isPeak": false
      },
      {
        "id": 334,
        "courtId": 167,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 530000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 168,
    "venueId": 84,
    "name": "Sân CG Basketball 1",
    "courtType": "Sàn gỗ thi đấu",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 168,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 335,
        "courtId": 168,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 320000,
        "isPeak": false
      },
      {
        "id": 336,
        "courtId": 168,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 500000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 169,
    "venueId": 84,
    "name": "Sân CG Basketball 2",
    "courtType": "Sàn gỗ thi đấu",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 169,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 337,
        "courtId": 169,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 320000,
        "isPeak": false
      },
      {
        "id": 338,
        "courtId": 169,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 500000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 170,
    "venueId": 85,
    "name": "Sân TL-BB 1 (5x5)",
    "courtType": "Acrylic NBA Standard",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 170,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 339,
        "courtId": 170,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 200000,
        "isPeak": false
      },
      {
        "id": 340,
        "courtId": 170,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 320000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 171,
    "venueId": 85,
    "name": "Sân TL-BB 2 (3x3)",
    "courtType": "Acrylic NBA Standard",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 171,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 341,
        "courtId": 171,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 130000,
        "isPeak": false
      },
      {
        "id": 342,
        "courtId": 171,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 200000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 172,
    "venueId": 86,
    "name": "Sân ULIS 1",
    "courtType": "Mặt sơn Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 172,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 343,
        "courtId": 172,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 180000,
        "isPeak": false
      },
      {
        "id": 344,
        "courtId": 172,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 290000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 173,
    "venueId": 86,
    "name": "Sân ULIS 2",
    "courtType": "Mặt sơn Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 173,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 345,
        "courtId": 173,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 180000,
        "isPeak": false
      },
      {
        "id": 346,
        "courtId": 173,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 290000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 174,
    "venueId": 87,
    "name": "Westlake Hoop 1",
    "courtType": "Mặt sân Acrylic Pro",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 174,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 347,
        "courtId": 174,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 230000,
        "isPeak": false
      },
      {
        "id": 348,
        "courtId": 174,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 360000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 175,
    "venueId": 87,
    "name": "Westlake Hoop 2",
    "courtType": "Mặt sân Acrylic Pro",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 175,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 349,
        "courtId": 175,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 230000,
        "isPeak": false
      },
      {
        "id": 350,
        "courtId": 175,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 360000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 176,
    "venueId": 88,
    "name": "Sân CVA 1",
    "courtType": "Sơn Acrylic thể thao",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 176,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 351,
        "courtId": 176,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 190000,
        "isPeak": false
      },
      {
        "id": 352,
        "courtId": 176,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 300000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 177,
    "venueId": 88,
    "name": "Sân CVA 2",
    "courtType": "Sơn Acrylic thể thao",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 177,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 353,
        "courtId": 177,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 190000,
        "isPeak": false
      },
      {
        "id": 354,
        "courtId": 177,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 300000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 178,
    "venueId": 89,
    "name": "Sân BĐ-BR 1 (Mái che)",
    "courtType": "Sàn cao su chuyên dụng",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 178,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 355,
        "courtId": 178,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 260000,
        "isPeak": false
      },
      {
        "id": 356,
        "courtId": 178,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 400000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 179,
    "venueId": 89,
    "name": "Sân BĐ-BR 2 (Mái che)",
    "courtType": "Sàn cao su chuyên dụng",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 179,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 357,
        "courtId": 179,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 260000,
        "isPeak": false
      },
      {
        "id": 358,
        "courtId": 179,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 400000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 180,
    "venueId": 90,
    "name": "Sân HC Basketball 1",
    "courtType": "Sàn gỗ thể thao",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 180,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 359,
        "courtId": 180,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 300000,
        "isPeak": false
      },
      {
        "id": 360,
        "courtId": 180,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 480000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 181,
    "venueId": 90,
    "name": "Sân HC Basketball 2",
    "courtType": "Sàn gỗ thể thao",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 181,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 361,
        "courtId": 181,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 300000,
        "isPeak": false
      },
      {
        "id": 362,
        "courtId": 181,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 480000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 182,
    "venueId": 91,
    "name": "Sân Hàng Đẫy 1",
    "courtType": "Acrylic tiêu chuẩn",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 182,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 363,
        "courtId": 182,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 200000,
        "isPeak": false
      },
      {
        "id": 364,
        "courtId": 182,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 320000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 183,
    "venueId": 91,
    "name": "Sân Hàng Đẫy 2",
    "courtType": "Acrylic tiêu chuẩn",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 183,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 365,
        "courtId": 183,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 200000,
        "isPeak": false
      },
      {
        "id": 366,
        "courtId": 183,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 320000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 184,
    "venueId": 92,
    "name": "Sân Y-BB 1 (5x5)",
    "courtType": "Mặt sơn Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 184,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 367,
        "courtId": 184,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 210000,
        "isPeak": false
      },
      {
        "id": 368,
        "courtId": 184,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 330000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 185,
    "venueId": 92,
    "name": "Sân Y-BB 2 (3x3)",
    "courtType": "Mặt sơn Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 185,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 369,
        "courtId": 185,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 130000,
        "isPeak": false
      },
      {
        "id": 370,
        "courtId": 185,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 210000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 186,
    "venueId": 93,
    "name": "Sân Tuổi Trẻ Hoop 1",
    "courtType": "Mặt sơn Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 186,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 371,
        "courtId": 186,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 190000,
        "isPeak": false
      },
      {
        "id": 372,
        "courtId": 186,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 300000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 187,
    "venueId": 93,
    "name": "Sân Tuổi Trẻ Hoop 2",
    "courtType": "Mặt sơn Acrylic",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 187,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 373,
        "courtId": 187,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 190000,
        "isPeak": false
      },
      {
        "id": 374,
        "courtId": 187,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 300000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 188,
    "venueId": 94,
    "name": "Sân NUCE 1",
    "courtType": "Acrylic chuyên dụng",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 188,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 375,
        "courtId": 188,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 190000,
        "isPeak": false
      },
      {
        "id": 376,
        "courtId": 188,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 310000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 189,
    "venueId": 94,
    "name": "Sân NUCE 2",
    "courtType": "Acrylic chuyên dụng",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 189,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 377,
        "courtId": 189,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 190000,
        "isPeak": false
      },
      {
        "id": 378,
        "courtId": 189,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 310000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 190,
    "venueId": 95,
    "name": "Sân Gỗ TX 1",
    "courtType": "Sàn gỗ Maple FIBA",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 190,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 379,
        "courtId": 190,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 350000,
        "isPeak": false
      },
      {
        "id": 380,
        "courtId": 190,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 550000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 191,
    "venueId": 95,
    "name": "Sân Gỗ TX 2",
    "courtType": "Sàn gỗ Maple FIBA",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 191,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 381,
        "courtId": 191,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 350000,
        "isPeak": false
      },
      {
        "id": 382,
        "courtId": 191,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 550000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 192,
    "venueId": 96,
    "name": "Sân Ams 1 (5x5)",
    "courtType": "Acrylic NBA Pro",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 192,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 383,
        "courtId": 192,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 220000,
        "isPeak": false
      },
      {
        "id": 384,
        "courtId": 192,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 340000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 193,
    "venueId": 96,
    "name": "Sân Ams 2 (3x3)",
    "courtType": "Acrylic NBA Pro",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 193,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 385,
        "courtId": 193,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 140000,
        "isPeak": false
      },
      {
        "id": 386,
        "courtId": 193,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 220000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 194,
    "venueId": 97,
    "name": "Linh Đàm Hoop 1",
    "courtType": "Mặt sơn thể thao",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 194,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 387,
        "courtId": 194,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 180000,
        "isPeak": false
      },
      {
        "id": 388,
        "courtId": 194,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 280000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 195,
    "venueId": 97,
    "name": "Linh Đàm Hoop 2",
    "courtType": "Mặt sơn thể thao",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 195,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 389,
        "courtId": 195,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 180000,
        "isPeak": false
      },
      {
        "id": 390,
        "courtId": 195,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 280000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 196,
    "venueId": 98,
    "name": "Sân HM-BR 1",
    "courtType": "Sàn cao su tổng hợp",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 196,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 391,
        "courtId": 196,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 260000,
        "isPeak": false
      },
      {
        "id": 392,
        "courtId": 196,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 420000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 197,
    "venueId": 98,
    "name": "Sân HM-BR 2",
    "courtType": "Sàn cao su tổng hợp",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 197,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 393,
        "courtId": 197,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 260000,
        "isPeak": false
      },
      {
        "id": 394,
        "courtId": 197,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 420000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 198,
    "venueId": 99,
    "name": "Sân HĐ-BB 1",
    "courtType": "Acrylic tiêu chuẩn",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 198,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 395,
        "courtId": 198,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 190000,
        "isPeak": false
      },
      {
        "id": 396,
        "courtId": 198,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 300000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 199,
    "venueId": 99,
    "name": "Sân HĐ-BB 2",
    "courtType": "Acrylic tiêu chuẩn",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 199,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 397,
        "courtId": 199,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 190000,
        "isPeak": false
      },
      {
        "id": 398,
        "courtId": 199,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 300000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 200,
    "venueId": 100,
    "name": "Riverside Hoop VIP 1",
    "courtType": "Sàn Acrylic Spalding",
    "isCovered": true,
    "status": "ACTIVE",
    "images": [
      {
        "id": 200,
        "imageUrl": "https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 399,
        "courtId": 200,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 280000,
        "isPeak": false
      },
      {
        "id": 400,
        "courtId": 200,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 450000,
        "isPeak": true
      }
    ]
  },
  {
    "id": 201,
    "venueId": 100,
    "name": "Riverside Hoop 2",
    "courtType": "Sàn Acrylic Spalding",
    "isCovered": false,
    "status": "ACTIVE",
    "images": [
      {
        "id": 201,
        "imageUrl": "https://images.unsplash.com/photo-1505666287802-931dc83948e9?auto=format&fit=crop&w=900&q=80",
        "isPrimary": true
      }
    ],
    "priceRules": [
      {
        "id": 401,
        "courtId": 201,
        "name": "Khung giờ ngày",
        "startTime": "06:00",
        "endTime": "17:00",
        "price": 220000,
        "isPeak": false
      },
      {
        "id": 402,
        "courtId": 201,
        "name": "Giờ vàng tối",
        "startTime": "17:00",
        "endTime": "23:00",
        "price": 350000,
        "isPeak": true
      }
    ]
  }
],
  coupons: [
    {
      id: 1,
      code: 'CHAOBANMOI',
      discountType: 'PERCENT',
      discountPercent: 10,
      maxDiscount: 50000,
      minOrderAmount: 100000,
      validFrom: '2026-01-01',
      validUntil: '2027-12-31',
      usageLimit: 500,
      usedCount: 12,
      isActive: true,
    },
    {
      id: 2,
      code: 'GIAM50K',
      discountType: 'FIXED',
      discountPercent: 0,
      discountAmount: 50000,
      maxDiscount: null,
      minOrderAmount: 200000,
      validFrom: '2026-01-01',
      validUntil: '2027-12-31',
      usageLimit: 200,
      usedCount: 0,
      isActive: true,
    },
  ],
  bookings: [
    {
      id: 101,
      bookingCode: 'SZ-20261105-8821',
      userId: 4,
      courtId: 1,
      bookingDate: new Date(Date.now() - 86400000).toISOString().slice(0, 10),
      startTime: '18:00',
      endTime: '20:00',
      startAt: new Date(Date.now() - 86400000 + 18 * 3600000).toISOString(),
      subtotalAmount: 440000,
      discountAmount: 0,
      totalAmount: 440000,
      paidAmount: 440000,
      refundAmount: 0,
      note: 'Chuẩn bị giúp mình 4 vợt thuê tại sân',
      status: 'CONFIRMED',
      holdExpiresAt: null,
      createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
      payment: { id: 1, bookingId: 101, amount: 440000, paidAmount: 440000, paymentMethod: 'VNPAY', transactionId: 'VNP-1482910', status: 'PAID', paidAt: new Date(Date.now() - 86400000).toISOString() },
    },
    {
      id: 102,
      bookingCode: 'SZ-20261106-3910',
      userId: 4,
      courtId: 1,
      bookingDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
      startTime: '20:00',
      endTime: '21:00',
      startAt: new Date(Date.now() + 86400000 + 20 * 3600000).toISOString(),
      subtotalAmount: 220000,
      discountAmount: 0,
      totalAmount: 220000,
      paidAmount: 0,
      refundAmount: 0,
      note: 'Đặt lịch giao lưu câu lạc bộ',
      status: 'PENDING',
      holdExpiresAt: new Date(Date.now() + 15 * 60000).toISOString(),
      createdAt: new Date().toISOString(),
      payment: { id: 2, bookingId: 102, amount: 220000, paidAmount: 0, paymentMethod: 'VIETQR', transactionId: null, status: 'PENDING' },
    },
  ],
  reviews: [
    {
      id: 1,
      bookingId: 101,
      userId: 4,
      courtId: 1,
      rating: 5,
      comment: 'Mặt sân Pickleball EPU rất mới, độ nảy chuẩn, mái che cao thoáng không sợ mưa nắng!',
      reply: 'Cảm ơn bạn Sơn đã ủng hộ EPU Arena! Hẹn gặp lại đội bạn vào tuần tới nhé.',
      replyAt: new Date().toISOString(),
      createdAt: new Date(Date.now() - 3600000 * 5).toISOString(),
    },
  ],
  notifications: [
    {
      id: 1,
      userId: 4,
      title: 'Chào mừng đến với SportZone!',
      message: 'Nhập mã CHAOBANMOI để được giảm ngay 10% (tối đa 50.000đ) khi đặt sân trực tuyến.',
      type: 'SYSTEM',
      isRead: false,
      createdAt: new Date().toISOString(),
    },
  ],
  matches: [
    {
      id: 1,
      title: 'Kèo Pickleball đôi nam nữ - Vui vẻ rèn luyện sức khỏe',
      sportSlug: 'pickleball',
      sportName: 'Pickleball',
      sportIcon: '🏓',
      venueId: 1,
      venueName: 'Cụm Sân Pickleball Điện Lực (EPU Arena)',
      venueAddress: '235 Hoàng Quốc Việt, Cổ Nhuế 1',
      district: 'Bắc Từ Liêm',
      date: '2026-11-07',
      startTime: '18:00',
      endTime: '20:00',
      matchType: 'GHEP_NGUOI',
      level: 'Mới chơi - Phong trào',
      neededCount: 2,
      joinedCount: 2,
      maxCount: 4,
      costType: 'Chia đều tiền sân (~45.000đ/người)',
      creatorName: 'Văn Tuấn',
      creatorPhone: '0981234567',
      creatorAvatar: 'VT',
      note: 'Bên mình đã có 2 vợt và 1 túi bóng thi đấu. Anh em mới chơi cứ tự tin vào giao lưu nhé!',
      status: 'OPEN',
      participants: [
        { name: 'Văn Tuấn (Chủ kèo)', phone: '0981234567', count: 1, joinedAt: '2026-11-06T10:00:00Z' },
        { name: 'Minh Thư', phone: '0912999888', count: 1, joinedAt: '2026-11-06T14:30:00Z' }
      ],
      createdAt: '2026-11-06T09:00:00Z'
    },
    {
      id: 2,
      title: 'FC Bão Lửa tìm đối tác giao lưu sân 7 người - Không quạu',
      sportSlug: 'bong-da-mini',
      sportName: 'Bóng đá mini',
      sportIcon: '⚽',
      venueId: 3,
      venueName: 'Tổ Hợp Bóng Đá Mini Thành Phát',
      venueAddress: '2 Hoàng Minh Giám, Trung Hòa',
      district: 'Cầu Giấy',
      date: '2026-11-07',
      startTime: '19:30',
      endTime: '21:00',
      matchType: 'TIM_DOI_THU',
      level: 'Phong trào trung bình',
      neededCount: 1,
      joinedCount: 0,
      maxCount: 1,
      costType: 'Đội thua trả 100% tiền sân',
      creatorName: 'Hoàng Nam',
      creatorPhone: '0988776655',
      creatorAvatar: 'HN',
      note: 'Đội văn phòng U30, đá đẹp mắt tôn trọng đối thủ, có quay video trận đấu full HD.',
      status: 'OPEN',
      participants: [],
      createdAt: '2026-11-06T11:20:00Z'
    },
    {
      id: 3,
      title: 'CLB Hồ Tùng Mậu - Cần 2 tay vợt cầu lông đánh đôi nam tối nay',
      sportSlug: 'cau-long',
      sportName: 'Cầu lông',
      sportIcon: '🏸',
      venueId: 2,
      venueName: 'CLB Cầu Lông Hồ Tùng Mậu',
      venueAddress: '126 Hồ Tùng Mậu, Mai Dịch',
      district: 'Cầu Giấy',
      date: '2026-11-07',
      startTime: '17:30',
      endTime: '19:30',
      matchType: 'GHEP_NGUOI',
      level: 'Khá - Căng tay',
      neededCount: 2,
      joinedCount: 2,
      maxCount: 4,
      costType: 'Chia đều tiền sân (~55.000đ/người)',
      creatorName: 'Thanh Tùng',
      creatorPhone: '0903456789',
      creatorAvatar: 'TT',
      note: 'Thảm Taraflex tiêu chuẩn, đã bao gồm cầu thi đấu Thành Công đỏ. Hoan nghênh các bạn tay vợt khá.',
      status: 'OPEN',
      participants: [
        { name: 'Thanh Tùng', phone: '0903456789', count: 1, joinedAt: '2026-11-06T12:00:00Z' },
        { name: 'Huy Hoàng', phone: '0934112233', count: 1, joinedAt: '2026-11-06T15:00:00Z' }
      ],
      createdAt: '2026-11-06T12:00:00Z'
    },
    {
      id: 4,
      title: 'Kèo đơn Tennis sân Cầu Giấy sáng Chủ Nhật',
      sportSlug: 'tennis',
      sportName: 'Tennis',
      sportIcon: '🎾',
      venueId: 2,
      venueName: 'Cụm Sân Quần Vợt Dịch Vọng',
      venueAddress: 'Dịch Vọng Hậu',
      district: 'Cầu Giấy',
      date: '2026-11-08',
      startTime: '07:00',
      endTime: '09:00',
      matchType: 'TIM_DOI_THU',
      level: 'Trình 2.5 - 3.0',
      neededCount: 1,
      joinedCount: 0,
      maxCount: 1,
      costType: 'Chia đều 50/50 tiền sân',
      creatorName: 'Bác Hùng',
      creatorPhone: '0912001122',
      creatorAvatar: 'BH',
      note: 'Tìm bạn đánh giao lưu cuối tuần thể lực tốt, đánh rally bền.',
      status: 'OPEN',
      participants: [],
      createdAt: '2026-11-06T14:00:00Z'
    },
    {
      id: 5,
      title: 'Kèo Bóng rổ 3x3 Half-Court & 5x5 Full-Court tối nay tại Hanoi Hoop Arena',
      sportSlug: 'bong-ro',
      sportName: 'Bóng rổ',
      sportIcon: '🏀',
      venueId: 81,
      venueName: 'Nhà Thi Đấu Bóng Rổ Hanoi Hoop Arena',
      venueAddress: 'Trần Thái Tông, Dịch Vọng Hậu',
      district: 'Cầu Giấy',
      date: '2026-11-09',
      startTime: '19:00',
      endTime: '21:00',
      matchType: 'GHEP_NGUOI',
      level: 'Phong trào trung bình',
      neededCount: 3,
      joinedCount: 7,
      maxCount: 10,
      costType: 'Chia đều tiền sân (~65.000đ/người)',
      creatorName: 'Minh Quân',
      creatorPhone: '0978112233',
      creatorAvatar: 'MQ',
      note: 'Sân sàn gỗ Maple tiêu chuẩn FIBA, có điều hòa mát lạnh và bảng điểm điện tử. Cần thêm 3 bạn đánh pickup game 5v5!',
      status: 'OPEN',
      participants: [
        { name: 'Minh Quân (Chủ kèo)', phone: '0978112233', count: 4, joinedAt: '2026-11-08T10:00:00Z' },
        { name: 'Đức Anh', phone: '0966554433', count: 3, joinedAt: '2026-11-08T15:00:00Z' }
      ],
      createdAt: '2026-11-08T10:00:00Z'
    }
  ],
};

function getFallbackDB() {
  const CURRENT_KEY = 'sportzone_fallback_db_v101';
  ['sportzone_fallback_db_v1', 'sportzone_fallback_db_v2', 'sportzone_fallback_db_v3', 'sportzone_fallback_db_v4', 'sportzone_fallback_db_v5', 'sportzone_fallback_db_v100'].forEach((k) => {
    try { localStorage.removeItem(k); } catch (_) {}
  });
  const raw = localStorage.getItem(CURRENT_KEY);
  if (!raw) {
    localStorage.setItem(CURRENT_KEY, JSON.stringify(INITIAL_FALLBACK_STATE));
    return JSON.parse(JSON.stringify(INITIAL_FALLBACK_STATE));
  }
  const parsed = JSON.parse(raw);
  // Tự động đồng bộ nếu dữ liệu trong máy người dùng chưa đủ 100 cụm sân hoặc thiếu môn thể thao
  if (!parsed.venues || parsed.venues.length < 100) {
    parsed.venues = INITIAL_FALLBACK_STATE.venues;
    parsed.courts = INITIAL_FALLBACK_STATE.courts;
    parsed.sports = INITIAL_FALLBACK_STATE.sports;
    localStorage.setItem(CURRENT_KEY, JSON.stringify(parsed));
  }
  if (!parsed.matches || parsed.matches.length === 0) {
    parsed.matches = INITIAL_FALLBACK_STATE.matches;
    localStorage.setItem(CURRENT_KEY, JSON.stringify(parsed));
  }
  return parsed;
}

function saveFallbackDB(db) {
  localStorage.setItem('sportzone_fallback_db_v101', JSON.stringify(db));
}

// ===== 2FA (Email OTP) helpers cho chế độ Offline Demo Fallback =====
const FALLBACK_OTP_TTL_MS = 5 * 60 * 1000;
const FALLBACK_OTP_MAX_ATTEMPTS = 5;
const FALLBACK_OTP_RESEND_COOLDOWN_MS = 60 * 1000;

async function fallbackHashOtp(code) {
  const text = String(code || '').trim();
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  }
  // Hash dự phòng cho trình duyệt rất cũ không hỗ trợ Web Crypto
  let h1 = 0x811c9dc5;
  let h2 = 0x1000193;
  for (let i = 0; i < text.length; i += 1) {
    h1 = Math.imul(h1 ^ text.charCodeAt(i), 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ text.charCodeAt(i), 0x85ebca6b) >>> 0;
  }
  return `demo-${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function fallbackMaskEmail(email) {
  if (!email || typeof email !== 'string' || !email.includes('@')) return '***';
  const [local, domain] = email.split('@');
  const visibleLen = local.length <= 2 ? 1 : 2;
  return `${local.slice(0, visibleLen)}***@${domain}`;
}

function clearFallbackOtp(user) {
  user.twoFactorOtpHash = null;
  user.twoFactorOtpExpires = null;
  user.twoFactorOtpAttempts = 0;
  user.twoFactorOtpSentAt = null;
}

function findFallbackPendingUser(db, tempToken) {
  const match = /^demo-2fa-(\d+)$/.exec(String(tempToken || ''));
  if (!match) return null;
  return db.users.find((u) => Number(u.id) === Number(match[1])) || null;
}

async function issueFallbackOtp(db, user, { enforceCooldown = false } = {}) {
  if (enforceCooldown && user.twoFactorOtpSentAt) {
    const elapsed = Date.now() - new Date(user.twoFactorOtpSentAt).getTime();
    const waitSeconds = Math.ceil((FALLBACK_OTP_RESEND_COOLDOWN_MS - elapsed) / 1000);
    if (!Number.isNaN(waitSeconds) && waitSeconds > 0) {
      throw new Error(`Vui lòng đợi ${waitSeconds} giây trước khi yêu cầu mã OTP mới`);
    }
  }

  const otp = String(Math.floor(Math.random() * 1000000)).padStart(6, '0');
  user.twoFactorOtpHash = await fallbackHashOtp(otp);
  user.twoFactorOtpExpires = Date.now() + FALLBACK_OTP_TTL_MS;
  user.twoFactorOtpAttempts = 0;
  user.twoFactorOtpSentAt = Date.now();
  saveFallbackDB(db);

  return {
    emailMasked: fallbackMaskEmail(user.email),
    deliveryMode: 'DEV_PREVIEW',
    devOtp: otp,
  };
}

async function verifyFallbackOtp(db, user, otp) {
  const cleanedOtp = String(otp || '').trim();
  if (!/^\d{6}$/.test(cleanedOtp)) {
    throw new Error('Vui lòng nhập mã OTP gồm 6 chữ số');
  }

  if (!user.twoFactorOtpHash || !user.twoFactorOtpExpires) {
    throw new Error('Không có mã OTP đang hoạt động, vui lòng yêu cầu mã mới');
  }

  if (Date.now() > Number(user.twoFactorOtpExpires)) {
    clearFallbackOtp(user);
    saveFallbackDB(db);
    throw new Error('Mã OTP đã hết hạn, vui lòng yêu cầu mã mới');
  }

  const inputHash = await fallbackHashOtp(cleanedOtp);
  if (inputHash !== user.twoFactorOtpHash) {
    const nextAttempts = Number(user.twoFactorOtpAttempts || 0) + 1;
    if (nextAttempts >= FALLBACK_OTP_MAX_ATTEMPTS) {
      clearFallbackOtp(user);
      saveFallbackDB(db);
      throw new Error('Bạn đã nhập sai OTP quá 5 lần. Vui lòng yêu cầu mã mới');
    }
    user.twoFactorOtpAttempts = nextAttempts;
    saveFallbackDB(db);
    const remaining = FALLBACK_OTP_MAX_ATTEMPTS - nextAttempts;
    throw new Error(`Mã OTP không chính xác (còn ${remaining} lần thử)`);
  }

  clearFallbackOtp(user);
  saveFallbackDB(db);
}

function fallbackNormalizeBackupCode(code) {
  return String(code || '').trim().toUpperCase().replace(/[\s-]+/g, '');
}

async function generateFallbackBackupCodes(count = 8) {
  const plainCodes = [];
  const hashedRecords = [];
  for (let i = 0; i < count; i += 1) {
    const raw = Math.floor(Math.random() * 0xffffffff).toString(16).toUpperCase().padStart(8, '0');
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    plainCodes.push(formatted);
    hashedRecords.push({ hash: await fallbackHashOtp(raw), used: false });
  }
  return { plainCodes, hashedRecords };
}

async function verifyFallbackTwoFactorProof(db, user, { otp, code, backupCode } = {}) {
  const rawBackup = backupCode ? String(backupCode).trim() : '';
  const rawCode = String(otp !== undefined ? otp : code || '').trim();
  const tryBackup =
    Boolean(rawBackup) || (!/^\d{6}$/.test(rawCode) && /^[A-F0-9]{8}$/.test(fallbackNormalizeBackupCode(rawCode)));

  if (tryBackup) {
    const normalized = fallbackNormalizeBackupCode(rawBackup || rawCode);
    const records = Array.isArray(user.twoFactorBackupCodes) ? user.twoFactorBackupCodes : [];
    const inputHash = await fallbackHashOtp(normalized);
    const matchIdx = records.findIndex((r) => r && !r.used && r.hash === inputHash);
    if (matchIdx === -1) {
      throw new Error('Mã dự phòng không chính xác hoặc đã được sử dụng');
    }
    records[matchIdx] = { ...records[matchIdx], used: true };
    user.twoFactorBackupCodes = records;
    clearFallbackOtp(user);
    saveFallbackDB(db);
    return;
  }

  if (!rawCode) {
    throw new Error('Vui lòng nhập mã OTP 6 chữ số hoặc mã dự phòng');
  }
  await verifyFallbackOtp(db, user, rawCode);
}

function hydrateVenue(db, v) {
  const sport = db.sports.find((s) => s.id === v.sportId) || db.sports[0];
  const owner = db.users.find((u) => u.id === v.ownerId) || db.users[1];
  const courts = db.courts
    .filter((c) => c.venueId === v.id)
    .map((c) => ({
      ...c,
      reviews: db.reviews
        .filter((r) => r.courtId === c.id)
        .map((r) => ({ ...r, user: db.users.find((u) => u.id === r.userId) })),
    }));
  const venueFacilities = (v.facilityIds || [1, 2, 3]).map((fid) => ({
    facilityId: fid,
    facility: db.facilities.find((f) => f.id === fid) || db.facilities[0],
  }));
  return {
    ...v,
    sport,
    owner,
    courts,
    venueFacilities,
    _count: { courts: courts.length },
  };
}

function hydrateBooking(db, b) {
  const court = db.courts.find((c) => c.id === b.courtId) || db.courts[0];
  const venue = db.venues.find((v) => v.id === court.venueId) || db.venues[0];
  const user = db.users.find((u) => u.id === b.userId) || db.users[3];
  const review = db.reviews.find((r) => r.bookingId === b.id) || null;
  return {
    ...b,
    user,
    review,
    court: {
      ...court,
      venue,
    },
  };
}

/**
 * Hết hạn giữ chỗ trong chế độ demo — dùng đúng ngưỡng của shared/paymentPolicy.
 */
function expireFallbackBookings(db) {
  const policy = window.SZPaymentPolicy;
  let changed = false;
  const now = Date.now();
  db.bookings.forEach((b) => {
    if (
      b.status === policy.BOOKING_STATUS.PENDING &&
      policy.isHoldExpired(b.holdExpiresAt, new Date(now))
    ) {
      b.status = policy.BOOKING_STATUS.EXPIRED;
      if (b.payment && b.payment.status === policy.PAYMENT_STATUS.PENDING) {
        b.payment.status = policy.PAYMENT_STATUS.FAILED;
      }
      changed = true;
    }
  });
  return changed;
}

/** Trừ lượt coupon khi thanh toán thành công (cùng quy tắc với paymentService.markPaid). */
function consumeFallbackCoupon(db, booking) {
  if (!booking.couponCode) return;
  const coupon = db.coupons.find((c) => c.code === booking.couponCode);
  if (coupon) coupon.usedCount = Number(coupon.usedCount || 0) + 1;
}

/**
 * Báo giá bằng shared/pricing — mock không được tự viết lại công thức giá.
 */
function buildFallbackQuote(db, body) {
  const pricing = window.SZPricing;
  const policy = window.SZPaymentPolicy;
  const court = db.courts.find((c) => Number(c.id) === Number(body.courtId));
  if (!court) throw new Error('Không tìm thấy sân con');
  const venue = db.venues.find((v) => Number(v.id) === Number(court.venueId)) || {};
  const bookingDate = String(body.bookingDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(bookingDate)) {
    throw new Error('Ngày đặt sân không hợp lệ');
  }
  let coupon = null;
  if (body.couponCode) {
    const code = String(body.couponCode).trim().toUpperCase();
    coupon = db.coupons.find((c) => String(c.code).toUpperCase() === code && c.isActive) || null;
    if (!coupon) throw new Error('Mã giảm giá không tồn tại hoặc đã hết hạn');
  }

  const priced = pricing.calculatePrice({
    court: {
      priceRules: court.priceRules || [],
      openTime: venue.openTime,
      closeTime: venue.closeTime,
    },
    date: bookingDate,
    startTime: body.startTime,
    endTime: body.endTime,
    coupon,
    now: new Date(),
  });

  return {
    courtId: court.id,
    courtName: court.name,
    venueId: venue.id,
    venueName: venue.name,
    bookingDate,
    startTime: body.startTime,
    endTime: body.endTime,
    items: priced.items,
    slots: priced.slots,
    durationMinutes: priced.durationMinutes,
    subtotal: priced.subtotal,
    discount: priced.discount,
    total: priced.total,
    discountAmount: priced.discount,
    totalAmount: priced.total,
    couponCode: coupon ? coupon.code : null,
    holdMinutes: policy.HOLD_MINUTES,
  };
}

const api = {
  isFallbackMode: false,
  _refreshPromise: null,

  getToken() {
    return localStorage.getItem('sportzone_token');
  },

  getRefreshToken() {
    return localStorage.getItem('sportzone_refresh_token');
  },

  setAuth(token, user, refreshToken) {
    if (token) localStorage.setItem('sportzone_token', token);
    if (user) localStorage.setItem('sportzone_user', JSON.stringify(user));
    if (refreshToken) localStorage.setItem('sportzone_refresh_token', refreshToken);
  },

  clearAuth() {
    localStorage.removeItem('sportzone_token');
    localStorage.removeItem('sportzone_refresh_token');
    localStorage.removeItem('sportzone_user');
  },

  async tryRefreshSession() {
    const refreshToken = this.getRefreshToken();
    if (!refreshToken) return false;
    if (this._refreshPromise) return this._refreshPromise;

    this._refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        if (!res.ok) return false;
        const json = await res.json();
        const data = json && json.data;
        if (!data || !data.accessToken) return false;
        this.setAuth(data.accessToken, data.user || this.getCurrentUser(), data.refreshToken);
        return true;
      } catch (_) {
        return false;
      } finally {
        this._refreshPromise = null;
      }
    })();

    return this._refreshPromise;
  },

  getCurrentUser() {
    const raw = localStorage.getItem('sportzone_user');
    return raw ? JSON.parse(raw) : null;
  },

  async request(path, options = {}) {
    const token = this.getToken();

    // Nếu đang ở chế độ Fallback (ví dụ trên VPS chưa bật SQL Server) hoặc dùng demo token -> xử lý trực tiếp qua Fallback DB
    if (this.isFallbackMode || (token && token.startsWith('demo-jwt-token-'))) {
      this.isFallbackMode = true;
      return this.handleFallback(path, options);
    }

    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    try {
      const response = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers,
      });

      const json = await response.json().catch(() => ({}));

      // Nếu lỗi 500 do DB hoặc môi trường chưa có SQL Server, chuyển sang Fallback Handler
      if (response.status >= 500) {
        this.isFallbackMode = true;
        return this.handleFallback(path, options);
      }

      // Token sai / hết hạn -> thử làm mới bằng refreshToken 1 lần trước khi đăng xuất
      if (
        response.status === 401 &&
        token &&
        !options._retriedRefresh &&
        !path.startsWith('/auth/login') &&
        !path.startsWith('/auth/refresh') &&
        !path.startsWith('/auth/2fa/verify-login') &&
        !path.startsWith('/auth/2fa/resend-login')
      ) {
        const refreshed = await this.tryRefreshSession();
        if (refreshed) {
          return this.request(path, { ...options, _retriedRefresh: true });
        }
        this.clearAuth();
        if (window.app) window.app.handleSessionExpired();
        throw new Error('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại');
      }

      if (!response.ok) {
        const err = new Error(json.message || 'Có lỗi xảy ra');
        err.status = response.status;
        throw err;
      }

      this.isFallbackMode = false;
      return json.data;
    } catch (err) {
      // Nếu lỗi mạng hoặc lỗi kết nối DB
      if (err.message.includes('Failed to fetch') || this.isFallbackMode) {
        this.isFallbackMode = true;
        return this.handleFallback(path, options);
      }
      throw err;
    }
  },

  /**
   * Xử lý đầy đủ nghiệp vụ khi MySQL chưa bật để việc trải nghiệm/bảo vệ đồ án luôn hoạt động 100%
   */
  async handleFallback(path, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const body = options.body ? JSON.parse(options.body) : {};
    const db = getFallbackDB();
    const currentUser = this.getCurrentUser();
    if (expireFallbackBookings(db)) {
      saveFallbackDB(db);
    }

    const [cleanPath, queryString] = path.split('?');
    const params = new URLSearchParams(queryString || '');

    const sanitizeFallbackUser = (targetUser) => {
      const safeUser = { ...targetUser };
      delete safeUser.password;
      delete safeUser.plainPassword;
      delete safeUser.twoFactorOtpHash;
      delete safeUser.twoFactorBackupCodes;
      return safeUser;
    };

    const buildFallbackSessionResponse = (targetUser) => {
      const accessToken = `demo-jwt-token-${targetUser.id}`;
      const refreshToken = `demo-refresh-token-${targetUser.id}-${Date.now()}`;
      const safeUser = sanitizeFallbackUser(targetUser);
      this.setAuth(accessToken, safeUser, refreshToken);
      return { user: safeUser, token: accessToken, accessToken, refreshToken };
    };

    const buildFallbackTwoFactorResponse = async (targetUser) => {
      const challenge = await issueFallbackOtp(db, targetUser, { enforceCooldown: false });
      return {
        requires2FA: true,
        requiresTwoFactor: true,
        tempToken: `demo-2fa-${targetUser.id}`,
        ...challenge,
      };
    };

    const isFallbackRealEmail = (rawEmail) => {
      const userEmail = String(rawEmail || '').trim().toLowerCase();
      const domain = userEmail.includes('@') ? userEmail.split('@').pop() : '';
      const blockedDomains = ['example.com', 'example.org', 'example.net', 'test.com', 'localhost', 'invalid', 'sportzone.vn'];
      const blockedSuffixes = ['.test', '.example', '.invalid', '.localhost', '.local'];
      return (
        /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(userEmail) &&
        !blockedDomains.includes(domain) &&
        !blockedSuffixes.some((s) => domain.endsWith(s))
      );
    };

    const requiresFallbackLoginOtp = (targetUser) =>
      Boolean(targetUser && (targetUser.twoFactorEnabled || isFallbackRealEmail(targetUser.email)));

    // 1. AUTH
    if (cleanPath === '/auth/login' && method === 'POST') {
      const user = db.users.find(
        (u) =>
          u.email.toLowerCase() === (body.email || '').trim().toLowerCase() &&
          (u.password === body.password || u.plainPassword === body.password)
      );
      if (!user) throw new Error('Email hoặc mật khẩu không chính xác');
      if (user.status !== 'ACTIVE') throw new Error('Tài khoản đã bị khóa hoặc chưa kích hoạt');

      if (requiresFallbackLoginOtp(user)) {
        return buildFallbackTwoFactorResponse(user);
      }
      return buildFallbackSessionResponse(user);
    }

    if (cleanPath === '/auth/refresh' && method === 'POST') {
      if (!body.refreshToken || !String(body.refreshToken).startsWith('demo-refresh-token-')) {
        throw new Error('Refresh token không hợp lệ hoặc đã hết hạn');
      }
      const userId = Number(String(body.refreshToken).split('-')[3]);
      const user = db.users.find((u) => Number(u.id) === userId);
      if (!user) throw new Error('Refresh token không hợp lệ');
      return buildFallbackSessionResponse(user);
    }

    if (cleanPath === '/auth/logout' && method === 'POST') {
      this.clearAuth();
      return null;
    }

    if (cleanPath === '/auth/register' && method === 'POST') {
      if (!isFallbackRealEmail(body.email)) {
        throw new Error('Email không chính xác');
      }
      const normalizedEmail = String(body.email).trim().toLowerCase();
      const exists = db.users.find((u) => u.email.toLowerCase() === normalizedEmail || u.phone === body.phone);
      if (exists) throw new Error('Email hoặc số điện thoại đã được sử dụng');
      const newUser = {
        id: Date.now(),
        fullName: body.fullName,
        email: normalizedEmail,
        phone: body.phone,
        password: body.password,
        role: ROLES.CUSTOMER,
        status: 'ACTIVE',
        twoFactorEnabled: true,
      };
      db.users.push(newUser);
      saveFallbackDB(db);
      return buildFallbackTwoFactorResponse(newUser);
    }

    if (cleanPath === '/auth/google-config' && method === 'GET') {
      return { clientId: localStorage.getItem('sportzone_google_client_id') || '' };
    }

    if (cleanPath === '/auth/google-config' && method === 'POST') {
      const clientId = (body.clientId || '').trim();
      if (!clientId || !clientId.includes('.apps.googleusercontent.com')) {
        throw new Error('Google Client ID không hợp lệ (cần có định dạng xxx.apps.googleusercontent.com)');
      }
      localStorage.setItem('sportzone_google_client_id', clientId);
      return { clientId };
    }

    if (cleanPath === '/auth/google' && method === 'POST') {
      let email = (body.email || '').trim().toLowerCase();
      let fullName = (body.fullName || '').trim();
      let avatar = body.avatar || '';

      if (body.credential && typeof body.credential === 'string' && body.credential.split('.').length === 3) {
        try {
          const payload = JSON.parse(atob(body.credential.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
          email = (payload.email || email).toLowerCase();
          fullName = payload.name || fullName;
          avatar = payload.picture || avatar;
        } catch (_) {}
      }

      if (!email && body.accessToken) {
        try {
          const gRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${body.accessToken}` },
          });
          if (gRes.ok) {
            const gProfile = await gRes.json();
            email = (gProfile.email || email).toLowerCase();
            fullName = gProfile.name || fullName;
            avatar = gProfile.picture || avatar;
          }
        } catch (_) {}
      }

      if (!email || !email.includes('@')) {
        throw new Error('Email tài khoản Google không hợp lệ');
      }

      let user = db.users.find((u) => u.email.toLowerCase() === email);
      const defaultAvatar =
        avatar ||
        `https://ui-avatars.com/api/?name=${encodeURIComponent(fullName || email.split('@')[0])}&background=0f3d26&color=fff&bold=true`;

      if (!user) {
        user = {
          id: Date.now(),
          fullName: fullName || email.split('@')[0],
          email,
          phone: '09' + String(Date.now()).slice(-8),
          password: 'google_oauth_password',
          role: ROLES.CUSTOMER,
          avatar: defaultAvatar,
          status: 'ACTIVE',
          twoFactorEnabled: false,
        };
        db.users.push(user);
        saveFallbackDB(db);
      } else {
        if (user.status !== 'ACTIVE') throw new Error('Tài khoản đã bị khóa hoặc chưa kích hoạt');
        if (!user.avatar && defaultAvatar) {
          user.avatar = defaultAvatar;
          saveFallbackDB(db);
        }
      }

      if (requiresFallbackLoginOtp(user)) {
        return buildFallbackTwoFactorResponse(user);
      }
      return buildFallbackSessionResponse(user);
    }

    if (cleanPath === '/auth/profile' && method === 'PUT') {
      if (!currentUser) throw new Error('Vui lòng đăng nhập');
      const idx = db.users.findIndex((u) => Number(u.id) === Number(currentUser.id));
      if (idx !== -1) {
        db.users[idx] = { ...db.users[idx], ...body };
        saveFallbackDB(db);
        const safeUser = sanitizeFallbackUser(db.users[idx]);
        localStorage.setItem('sportzone_user', JSON.stringify(safeUser));
        return { user: safeUser };
      }
      throw new Error('Không tìm thấy tài khoản');
    }

    if (cleanPath === '/auth/change-password' && method === 'PUT') {
      if (!currentUser) throw new Error('Vui lòng đăng nhập');
      const idx = db.users.findIndex((u) => Number(u.id) === Number(currentUser.id));
      if (idx === -1) throw new Error('Không tìm thấy tài khoản');
      const u = db.users[idx];
      if (u.password !== body.currentPassword && u.plainPassword !== body.currentPassword) {
        throw new Error('Mật khẩu hiện tại không chính xác');
      }
      if (!body.newPassword || body.newPassword.length < 6) {
        throw new Error('Mật khẩu mới phải có tối thiểu 6 ký tự');
      }
      db.users[idx].password = body.newPassword;
      db.users[idx].plainPassword = body.newPassword;
      saveFallbackDB(db);
      return null;
    }

    // 1.1. TWO-FACTOR AUTHENTICATION (EMAIL OTP + BACKUP CODES)
    if (cleanPath === '/auth/2fa/verify-login' && method === 'POST') {
      const user = findFallbackPendingUser(db, body.tempToken);
      if (!user) throw new Error('Phiên xác minh 2FA không hợp lệ hoặc đã hết hạn');

      await verifyFallbackTwoFactorProof(db, user, body);
      return buildFallbackSessionResponse(user);
    }

    if (cleanPath === '/auth/2fa/resend-login' && method === 'POST') {
      const user = findFallbackPendingUser(db, body.tempToken);
      if (!user) throw new Error('Phiên xác minh 2FA không hợp lệ hoặc đã hết hạn');

      return issueFallbackOtp(db, user, { enforceCooldown: true });
    }

    if (cleanPath === '/auth/2fa/enable/request' && method === 'POST') {
      if (!currentUser) throw new Error('Vui lòng đăng nhập');
      const idx = db.users.findIndex((u) => Number(u.id) === Number(currentUser.id));
      if (idx === -1) throw new Error('Không tìm thấy tài khoản');
      if (db.users[idx].twoFactorEnabled) {
        throw new Error('Xác thực 2 lớp (2FA) đã được bật trên tài khoản này');
      }
      if (!isFallbackRealEmail(db.users[idx].email)) {
        throw new Error('Email không chính xác');
      }

      return issueFallbackOtp(db, db.users[idx], { enforceCooldown: true });
    }

    if (cleanPath === '/auth/2fa/enable/confirm' && method === 'POST') {
      if (!currentUser) throw new Error('Vui lòng đăng nhập');
      const idx = db.users.findIndex((u) => Number(u.id) === Number(currentUser.id));
      if (idx === -1) throw new Error('Không tìm thấy tài khoản');

      await verifyFallbackOtp(db, db.users[idx], body.otp ?? body.code);
      const { plainCodes, hashedRecords } = await generateFallbackBackupCodes(8);
      db.users[idx].twoFactorEnabled = true;
      db.users[idx].twoFactorBackupCodes = hashedRecords;
      saveFallbackDB(db);

      const updatedUser = sanitizeFallbackUser(db.users[idx]);
      this.setAuth(this.getToken(), updatedUser);
      return { user: updatedUser, backupCodes: plainCodes };
    }

    if (cleanPath === '/auth/2fa/disable/request' && method === 'POST') {
      if (!currentUser) throw new Error('Vui lòng đăng nhập');
      const idx = db.users.findIndex((u) => Number(u.id) === Number(currentUser.id));
      if (idx === -1) throw new Error('Không tìm thấy tài khoản');
      if (!db.users[idx].twoFactorEnabled) {
        throw new Error('Tài khoản hiện chưa bật xác thực 2 lớp (2FA)');
      }

      return issueFallbackOtp(db, db.users[idx], { enforceCooldown: true });
    }

    if (cleanPath === '/auth/2fa/disable' && method === 'POST') {
      if (!currentUser) throw new Error('Vui lòng đăng nhập');
      const idx = db.users.findIndex((u) => Number(u.id) === Number(currentUser.id));
      if (idx === -1) throw new Error('Không tìm thấy tài khoản');

      const target = db.users[idx];
      if (target.password !== body.password && target.plainPassword !== body.password) {
        throw new Error('Mật khẩu hiện tại không chính xác');
      }

      await verifyFallbackTwoFactorProof(db, target, body);

      target.twoFactorEnabled = false;
      target.twoFactorBackupCodes = null;
      clearFallbackOtp(target);
      saveFallbackDB(db);

      const updatedUser = sanitizeFallbackUser(target);
      this.setAuth(this.getToken(), updatedUser);
      return { user: updatedUser };
    }

    // 2. SPORTS & FACILITIES
    if (cleanPath === '/sports' && method === 'GET') {
      return {
        sports: db.sports.map((s) => ({
          ...s,
          _count: { venues: db.venues.filter((v) => v.sportId === s.id).length },
        })),
      };
    }

    if (cleanPath === '/sports' && method === 'POST') {
      const sport = { id: Date.now(), ...body, _count: { venues: 0 } };
      db.sports.push(sport);
      saveFallbackDB(db);
      return { sport };
    }

    if (cleanPath.startsWith('/sports/') && method === 'DELETE') {
      const sportId = parseInt(cleanPath.split('/')[2]);
      const inUse = db.venues.filter((v) => v.sportId === sportId).length;
      if (inUse > 0) {
        throw new Error(`Không thể xóa môn thể thao này vì đang có ${inUse} cụm sân sử dụng`);
      }
      db.sports = db.sports.filter((s) => s.id !== sportId);
      saveFallbackDB(db);
      return null;
    }

    if (cleanPath === '/sports/facilities' && method === 'GET') {
      return { facilities: db.facilities };
    }

    // 3. VENUES
    if (cleanPath === '/venues' && method === 'GET') {
      const search = (params.get('search') || '').toLowerCase();
      const sport = params.get('sport') || '';
      const district = (params.get('district') || '').toLowerCase();

      const filtered = db.venues
        .filter((v) => v.status === 'APPROVED')
        .map((v) => hydrateVenue(db, v))
        .filter((v) => {
          if (sport && v.sport.slug !== sport) return false;
          if (district && !v.district.toLowerCase().includes(district)) return false;
          if (
            search &&
            !v.name.toLowerCase().includes(search) &&
            !v.address.toLowerCase().includes(search) &&
            !v.district.toLowerCase().includes(search)
          ) {
            return false;
          }
          return true;
        });

      return { venues: filtered, pagination: { page: 1, limit: 10, total: filtered.length } };
    }

    if (cleanPath === '/venues/owner/me' && method === 'GET') {
      if (!isAdmin(currentUser)) {
        throw new Error('Chỉ Quản trị viên mới có quyền quản lý cụm sân');
      }
      const venues = db.venues.map((v) => hydrateVenue(db, v));
      return { venues };
    }

    if (cleanPath.match(/^\/venues\/\d+\/availability$/) && method === 'GET') {
      const venueId = parseInt(cleanPath.split('/')[2]);
      const dateStr = params.get('date') || new Date().toISOString().slice(0, 10);
      const venue = db.venues.find((v) => v.id === venueId);
      if (!venue) throw new Error('Không tìm thấy cụm sân');

      const openTime = venue.openTime || '06:00';
      const closeTime = venue.closeTime || '23:00';
      const courts = db.courts.filter((c) => c.venueId === venueId && c.status === 'ACTIVE');
      const pricing = window.SZPricing;
      const policy = window.SZPaymentPolicy;
      const dayOfWeek = policy.getGmt7DayOfWeek(dateStr);

      const targetDate = new Date(`${dateStr}T00:00:00Z`);
      const previousDateStr = new Date(targetDate.getTime() - 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
      const courtsAvailability = courts.map((court) => {
        const courtBookings = db.bookings.filter(
          (b) =>
            b.courtId === court.id &&
            [dateStr, previousDateStr].includes(String(b.bookingDate).slice(0, 10)) &&
            [window.SZPaymentPolicy.BOOKING_STATUS.PENDING, window.SZPaymentPolicy.BOOKING_STATUS.CONFIRMED].includes(b.status)
        );
        const slots = pricing.buildSlots(openTime, closeTime, pricing.SLOT_MINUTES).map((slot) => {
          const bookedItem = courtBookings.find((b) =>
            pricing
              .getOccupiedRangesOnDate(b.bookingDate, b.startTime, b.endTime, dateStr)
              .some((range) => pricing.rangesOverlap(slot, range))
          );
          const priced = pricing.getSlotPrice(court.priceRules || [], slot.startTime, dayOfWeek);
          return {
            startTime: slot.startTime,
            endTime: slot.endTime,
            price: priced ? priced.price : null,
            hourlyPrice: priced ? priced.hourlyPrice : null,
            isPeak: priced ? priced.isPeak : false,
            isBooked: Boolean(bookedItem),
            bookingStatus: bookedItem ? bookedItem.status : null,
          };
        });
        return {
          courtId: court.id,
          courtName: court.name,
          courtType: court.courtType,
          isCovered: court.isCovered,
          slots,
        };
      });

      return {
        venueId: venue.id,
        venueName: venue.name,
        date: dateStr,
        openTime,
        closeTime,
        slotMinutes: pricing.SLOT_MINUTES,
        holdMinutes: policy.HOLD_MINUTES,
        courts: courtsAvailability,
      };
    }

    if (cleanPath.startsWith('/venues/') && method === 'GET') {
      const slugOrId = cleanPath.split('/')[2];
      const v = db.venues.find((item) => item.slug === slugOrId || String(item.id) === slugOrId);
      if (!v) throw new Error('Không tìm thấy cụm sân');
      return { venue: hydrateVenue(db, v) };
    }

    if (cleanPath === '/venues' && method === 'POST') {
      const slug = body.slug || `cum-san-${Date.now().toString().slice(-4)}`;
      const newVenue = {
        id: Date.now(),
        ownerId: currentUser.id,
        sportId: parseInt(body.sportId),
        name: body.name,
        slug,
        address: body.address,
        district: body.district,
        city: body.city || 'Hà Nội',
        description: body.description,
        phone: body.phone,
        openTime: body.openTime || '06:00',
        closeTime: body.closeTime || '23:00',
        ratingAvg: 5.0,
        reviewCount: 0,
        status: 'APPROVED',
        facilityIds: body.facilityIds || [1, 2],
      };
      db.venues.push(newVenue);
      saveFallbackDB(db);
      return { venue: hydrateVenue(db, newVenue) };
    }

    // 4. COURTS
    if (cleanPath === '/courts' && method === 'POST') {
      const newCourt = {
        id: Date.now(),
        venueId: parseInt(body.venueId),
        name: body.name,
        courtType: body.courtType || 'Standard',
        isCovered: body.isCovered !== false,
        status: 'ACTIVE',
        images: body.images || [],
        priceRules: body.priceRules || [
          { id: Date.now() + 1, name: 'Giờ thường', startTime: '06:00', endTime: '17:00', price: 140000, isPeak: false },
          { id: Date.now() + 2, name: 'Giờ cao điểm', startTime: '17:00', endTime: '23:00', price: 200000, isPeak: true },
        ],
      };
      db.courts.push(newCourt);
      saveFallbackDB(db);
      return { court: newCourt };
    }

    if (cleanPath.startsWith('/courts/') && method === 'PUT') {
      const courtId = parseInt(cleanPath.split('/')[2]);
      const idx = db.courts.findIndex((c) => c.id === courtId);
      if (idx === -1) throw new Error('Không tìm thấy sân con');
      db.courts[idx] = { ...db.courts[idx], ...body };
      saveFallbackDB(db);
      return { court: db.courts[idx] };
    }

    if (cleanPath.startsWith('/courts/') && method === 'DELETE') {
      const courtId = parseInt(cleanPath.split('/')[2]);
      const activeCount = db.bookings.filter(
        (b) => b.courtId === courtId && [window.SZPaymentPolicy.BOOKING_STATUS.PENDING, window.SZPaymentPolicy.BOOKING_STATUS.CONFIRMED].includes(b.status)
      ).length;
      if (activeCount > 0) {
        throw new Error(`Không thể xóa sân con vì đang có ${activeCount} lịch đặt đang hoạt động`);
      }
      db.courts = db.courts.filter((c) => c.id !== courtId);
      saveFallbackDB(db);
      return null;
    }

    // 5. COUPONS (dùng shared/pricing, không tự tính giảm giá)
    if (cleanPath === '/coupons' && method === 'GET') {
      return { coupons: db.coupons.filter((c) => c.isActive) };
    }

    if (cleanPath === '/coupons/apply' && method === 'POST') {
      const range = body.startTime && body.endTime
        ? { startTime: body.startTime, endTime: body.endTime }
        : null;
      if (!range) throw new Error('Cần chọn khung giờ sân trước khi áp mã');
      const quote = buildFallbackQuote(db, { ...body, couponCode: body.code });
      return {
        coupon: db.coupons.find((c) => c.code === quote.couponCode) || null,
        discountAmount: quote.discountAmount,
        finalAmount: quote.totalAmount,
        quote,
      };
    }

    // 6. BOOKINGS
    if (cleanPath === '/bookings/quote' && method === 'POST') {
      return { quote: buildFallbackQuote(db, body) };
    }

    if (cleanPath === '/bookings' && method === 'POST') {
      const quote = buildFallbackQuote(db, body);

      // Chống trùng lịch: đơn PENDING (còn hạn giữ chỗ) hoặc CONFIRMED đều chiếm slot.
      // So sánh theo đoạn thời gian thực tế để bắt cả khung giờ qua nửa đêm.
      const pricingForConflict = window.SZPricing;
      const quoteDate = new Date(`${quote.bookingDate}T00:00:00Z`);
      const conflictDates = [
        quote.bookingDate,
        new Date(quoteDate.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      ].filter(
        (dateStr) =>
          pricingForConflict.getOccupiedRangesOnDate(
            quote.bookingDate,
            quote.startTime,
            quote.endTime,
            dateStr
          ).length > 0
      );
      const conflict = db.bookings.find((b) => {
        if (Number(b.courtId) !== Number(quote.courtId)) return false;
        if (![window.SZPaymentPolicy.BOOKING_STATUS.PENDING, window.SZPaymentPolicy.BOOKING_STATUS.CONFIRMED].includes(b.status)) return false;
        return conflictDates.some((dateStr) => {
          const candidateRanges = pricingForConflict.getOccupiedRangesOnDate(
            quote.bookingDate,
            quote.startTime,
            quote.endTime,
            dateStr
          );
          const existingRanges = pricingForConflict.getOccupiedRangesOnDate(
            b.bookingDate,
            b.startTime,
            b.endTime,
            dateStr
          );
          return candidateRanges.some((candidate) =>
            existingRanges.some((existing) => pricingForConflict.rangesOverlap(candidate, existing))
          );
        });
      });
      if (conflict) {
        throw new Error('Khung giờ bạn chọn vừa có người đặt trước! Vui lòng chọn khung giờ khác.');
      }

      const policy = window.SZPaymentPolicy;
      const now = new Date();
      const startAt = policy.toGmt7Instant(quote.bookingDate, quote.startTime);
      const newBooking = {
        id: Date.now(),
        bookingCode: `SZ-${quote.bookingDate.replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`,
        userId: currentUser.id,
        courtId: quote.courtId,
        bookingDate: quote.bookingDate,
        startTime: quote.startTime,
        endTime: quote.endTime,
        startAt: startAt ? startAt.toISOString() : null,
        subtotalAmount: quote.subtotal,
        discountAmount: quote.discountAmount,
        totalAmount: quote.totalAmount,
        paidAmount: 0,
        refundAmount: 0,
        couponCode: quote.couponCode,
        note: body.note || '',
        status: policy.BOOKING_STATUS.PENDING,
        holdExpiresAt: new Date(now.getTime() + policy.HOLD_MINUTES * 60000).toISOString(),
        createdAt: now.toISOString(),
        slots: quote.slots,
        payment: {
          id: Date.now() + 1,
          amount: quote.totalAmount,
          paymentMethod: policy.isValidPaymentMethod(body.paymentMethod)
            ? body.paymentMethod
            : policy.PAYMENT_METHOD.VIETQR,
          status: policy.PAYMENT_STATUS.PENDING,
        },
      };

      // Coupon chỉ bị trừ lượt khi thanh toán thành công, giống backend markPaid.

      db.bookings.unshift(newBooking);
      db.notifications.unshift({
        id: Date.now() + 2,
        userId: currentUser.id,
        title: 'Đặt sân thành công',
        message: `Đơn ${newBooking.bookingCode} giữ chỗ ${policy.HOLD_MINUTES} phút. Vui lòng hoàn tất thanh toán trước khi hết hạn.`,
        type: 'BOOKING',
        isRead: false,
        createdAt: now.toISOString(),
      });
      saveFallbackDB(db);
      return { booking: hydrateBooking(db, newBooking), payment: newBooking.payment };
    }

    if (cleanPath === '/bookings/me' && method === 'GET') {
      if (!currentUser) {
        throw new Error('Vui lòng đăng nhập để xem lịch đặt sân của bạn');
      }
      const bookings = db.bookings
        .filter((b) => Number(b.userId) === Number(currentUser.id))
        .map((b) => hydrateBooking(db, b));
      return { bookings };
    }

    if (cleanPath === '/bookings/owner' && method === 'GET') {
      if (!isAdmin(currentUser)) {
        throw new Error('Chỉ Quản trị viên mới có quyền quản lý lịch đặt');
      }
      const bookings = db.bookings.map((b) => hydrateBooking(db, b));
      return { bookings };
    }

    if (cleanPath.match(/^\/bookings\/\d+$/) && method === 'GET') {
      const bookingId = parseInt(cleanPath.split('/')[2]);
      const booking = db.bookings.find((b) => Number(b.id) === bookingId);
      if (!booking) throw new Error('Không tìm thấy đơn đặt sân');
      if (!isAdmin(currentUser) && Number(booking.userId) !== Number(currentUser?.id)) {
        throw new Error('Bạn không có quyền xem đơn đặt sân này');
      }
      return { booking: hydrateBooking(db, booking) };
    }

    if (cleanPath.match(/^\/bookings\/\d+\/cancel$/) && method === 'POST') {
      const bookingId = parseInt(cleanPath.split('/')[2]);
      const booking = db.bookings.find((b) => Number(b.id) === bookingId);
      if (!booking) throw new Error('Không tìm thấy đơn đặt sân');
      const policy = window.SZPaymentPolicy;
      if (!isAdmin(currentUser) && Number(booking.userId) !== Number(currentUser?.id)) {
        throw new Error('Bạn chỉ có thể hủy đơn của chính mình');
      }
      if (!policy.canTransitionBooking(booking.status, policy.BOOKING_STATUS.CANCELLED)) {
        throw new Error('Đơn đặt sân không ở trạng thái có thể hủy');
      }
      const payment = booking.payment || {};
      const wasPaid = payment.status === policy.PAYMENT_STATUS.PAID;
      const paidAmount = Number(payment.paidAmount || 0);
      const refund = policy.calculateRefund({
        paidAmount,
        startAt: booking.startAt,
        now: new Date(),
      });
      booking.status = policy.BOOKING_STATUS.CANCELLED;
      booking.refundAmount = refund.refundAmount;
      booking.slots = [];
      if (payment && payment.status === policy.PAYMENT_STATUS.PAID) {
        if (refund.eligible) {
          payment.status = policy.PAYMENT_STATUS.REFUND_PENDING;
          payment.refundAmount = refund.refundAmount;
        }
      } else if (payment && payment.status === policy.PAYMENT_STATUS.PENDING) {
        payment.status = policy.PAYMENT_STATUS.FAILED;
      } else if (payment && payment.status === policy.PAYMENT_STATUS.REFUND_PENDING) {
        payment.refundAmount = refund.refundAmount;
      }
      // Chỉ hoàn lượt coupon nếu đơn đã thanh toán (lượt đã bị trừ khi xác nhận thanh toán).
      if (wasPaid && booking.couponCode) {
        const coupon = db.coupons.find((c) => c.code === booking.couponCode);
        if (coupon) coupon.usedCount = Math.max(0, Number(coupon.usedCount || 1) - 1);
      }
      saveFallbackDB(db);
      return { booking: hydrateBooking(db, booking), refund };
    }

    // 7. PAYMENTS
    if (cleanPath.match(/^\/payments\/\d+\/vnpay$/) && method === 'POST') {
      const bookingId = parseInt(cleanPath.split('/')[2]);
      const booking = db.bookings.find((b) => Number(b.id) === bookingId);
      if (!booking) throw new Error('Không tìm thấy đơn đặt sân');
      if (!isAdmin(currentUser) && Number(booking.userId) !== Number(currentUser?.id)) {
        throw new Error('Bạn chỉ có thể thanh toán đơn của chính mình');
      }
      const policy = window.SZPaymentPolicy;
      if (booking.status !== policy.BOOKING_STATUS.PENDING) {
        throw new Error('Đơn đặt sân không còn ở trạng thái chờ thanh toán');
      }
      // Demo không có cổng thật: mô phỏng VNPay trả về thành công ngay.
      booking.payment.status = policy.PAYMENT_STATUS.PAID;
      booking.payment.paidAmount = booking.payment.amount;
      booking.payment.paymentMethod = policy.PAYMENT_METHOD.VNPAY;
      booking.payment.paidAt = new Date().toISOString();
      booking.paidAmount = booking.payment.amount;
      booking.status = policy.BOOKING_STATUS.CONFIRMED;
      booking.holdExpiresAt = null;
      consumeFallbackCoupon(db, booking);
      saveFallbackDB(db);
      const code = encodeURIComponent(booking.bookingCode);
      return {
        bookingCode: booking.bookingCode,
        amount: booking.payment.amount,
        paymentUrl: `${window.location.pathname}?payment=success&code=${code}&source=vnpay`,
      };
    }

    if (cleanPath.match(/^\/payments\/\d+\/transfer-notice$/) && method === 'POST') {
      const bookingId = parseInt(cleanPath.split('/')[2]);
      const booking = db.bookings.find((b) => Number(b.id) === bookingId);
      if (!booking) throw new Error('Không tìm thấy đơn đặt sân');
      if (!isAdmin(currentUser) && Number(booking.userId) !== Number(currentUser?.id)) {
        throw new Error('Bạn chỉ có thể báo chuyển khoản cho đơn của chính mình');
      }
      db.notifications.unshift({
        id: Date.now(),
        userId: booking.userId,
        title: 'Đã ghi nhận chuyển khoản',
        message: `Đơn ${booking.bookingCode} đang chờ ADMIN đối chiếu và xác nhận thanh toán.`,
        type: 'PAYMENT',
        isRead: false,
        createdAt: new Date().toISOString(),
      });
      saveFallbackDB(db);
      return { recorded: true };
    }

    if (cleanPath.match(/^\/payments\/\d+\/confirm$/) && method === 'POST') {
      if (!isAdmin(currentUser)) throw new Error('Chỉ ADMIN mới được xác nhận thanh toán');
      const bookingId = parseInt(cleanPath.split('/')[2]);
      const booking = db.bookings.find((b) => Number(b.id) === bookingId);
      if (!booking || !booking.payment) throw new Error('Không tìm thấy giao dịch thanh toán');
      const policy = window.SZPaymentPolicy;
      if (booking.payment.status !== policy.PAYMENT_STATUS.PENDING) {
        throw new Error('Giao dịch không ở trạng thái chờ xác nhận');
      }
      booking.payment.status = policy.PAYMENT_STATUS.PAID;
      booking.payment.paidAmount = booking.payment.amount;
      booking.payment.confirmedBy = currentUser.id;
      booking.payment.paidAt = new Date().toISOString();
      booking.paidAmount = booking.payment.amount;
      booking.status = policy.BOOKING_STATUS.CONFIRMED;
      booking.holdExpiresAt = null;
      consumeFallbackCoupon(db, booking);
      saveFallbackDB(db);
      return { booking: hydrateBooking(db, booking), payment: booking.payment };
    }

    if (cleanPath.match(/^\/payments\/\d+\/refund\/confirm$/) && method === 'POST') {
      if (!isAdmin(currentUser)) throw new Error('Chỉ ADMIN mới được xác nhận hoàn tiền');
      const bookingId = parseInt(cleanPath.split('/')[2]);
      const booking = db.bookings.find((b) => Number(b.id) === bookingId);
      if (!booking || !booking.payment) throw new Error('Không tìm thấy giao dịch thanh toán');
      const policy = window.SZPaymentPolicy;
      if (booking.payment.status !== policy.PAYMENT_STATUS.REFUND_PENDING) {
        throw new Error('Giao dịch không ở trạng thái chờ hoàn tiền');
      }
      booking.payment.status = policy.PAYMENT_STATUS.REFUNDED;
      booking.payment.refundedAt = new Date().toISOString();
      saveFallbackDB(db);
      return { payment: booking.payment };
    }

    // 8. REVIEWS
    if (cleanPath === '/reviews' && method === 'POST') {
      const booking = db.bookings.find((b) => b.id === parseInt(body.bookingId));
      if (!booking) throw new Error('Không tìm thấy đơn đặt sân');
      const policy = window.SZPaymentPolicy;
      const endAt = policy.toGmt7Instant(
        String(booking.bookingDate).slice(0, 10),
        booking.endTime
      );
      if (
        booking.status !== policy.BOOKING_STATUS.CONFIRMED ||
        !endAt ||
        endAt.getTime() > Date.now()
      ) {
        throw new Error('Chỉ có thể đánh giá sau khi lịch đặt đã được xác nhận và đã chơi xong');
      }
      const newReview = {
        id: Date.now(),
        bookingId: booking.id,
        userId: currentUser.id,
        courtId: booking.courtId,
        rating: parseInt(body.rating),
        comment: body.comment,
        createdAt: new Date().toISOString(),
      };
      db.reviews.unshift(newReview);
      saveFallbackDB(db);
      return { review: newReview };
    }

    if (cleanPath.match(/^\/reviews\/\d+\/reply$/) && method === 'PATCH') {
      const reviewId = parseInt(cleanPath.split('/')[2]);
      const idx = db.reviews.findIndex((r) => r.id === reviewId);
      if (idx !== -1) {
        db.reviews[idx].reply = body.reply;
        db.reviews[idx].replyAt = new Date().toISOString();
        saveFallbackDB(db);
        return { review: db.reviews[idx] };
      }
    }

    // 9. NOTIFICATIONS
    if (cleanPath === '/notifications' && method === 'GET') {
      const list = db.notifications.filter((n) => !currentUser || n.userId === currentUser.id);
      return {
        notifications: list,
        unreadCount: list.filter((n) => !n.isRead).length,
      };
    }

    if (cleanPath === '/notifications/read-all' && method === 'PATCH') {
      db.notifications.forEach((n) => {
        if (currentUser && n.userId === currentUser.id) n.isRead = true;
      });
      saveFallbackDB(db);
      return null;
    }

    // 10. ADMIN: QUẢN LÝ CỤM SÂN & DOANH THU
    if (cleanPath === '/admin/venue-stats' && method === 'GET') {
      if (!isAdmin(currentUser)) {
        throw new Error('Chỉ Quản trị viên mới có quyền xem thống kê');
      }
      const myVenues = db.venues;
      const myVenueIds = myVenues.map((v) => v.id);
      const myCourts = db.courts.filter((c) => myVenueIds.includes(c.venueId));
      const myBookings = db.bookings
        .map((b) => hydrateBooking(db, b))
        .filter((b) => myVenueIds.includes(b.court.venueId));
      const totalRevenue = myBookings.reduce(
        (sum, b) => sum + Number(b.payment?.paidAmount || 0) - Number(b.payment?.refundAmount || 0),
        0
      );

      return {
        summary: {
          totalVenues: myVenues.length,
          totalCourts: myCourts.length,
          totalBookings: myBookings.length,
          completedBookings: myBookings.filter((b) => b.status === window.SZPaymentPolicy.BOOKING_STATUS.CONFIRMED).length,
          cancelledBookings: myBookings.filter((b) => b.status === window.SZPaymentPolicy.BOOKING_STATUS.CANCELLED).length,
          totalRevenue,
        },
        recentBookings: myBookings,
      };
    }

    if (cleanPath === '/admin/stats' && method === 'GET') {
      const totalRevenue = db.bookings.reduce(
        (sum, b) => sum + Number(b.payment?.paidAmount || 0) - Number(b.payment?.refundAmount || 0),
        0
      );
      return {
        summary: {
          totalUsers: db.users.length,
          totalVenues: db.venues.length,
          pendingVenues: db.venues.filter((v) => v.status === 'PENDING').length,
          totalCourts: db.courts.length,
          totalBookings: db.bookings.length,
          totalRevenue,
        },
        recentBookings: db.bookings.map((b) => hydrateBooking(db, b)),
      };
    }

    if (cleanPath === '/admin/users' && method === 'GET') {
      const passwordMode = db.passwordMode || 'PLAIN';
      return {
        passwordMode,
        users: db.users.map((u) => ({
          ...u,
          plainPassword: u.plainPassword || (!String(u.password || '').startsWith('$2') ? u.password : 'password123'),
          role: { name: u.role?.name || u.role || ROLES.CUSTOMER },
        })),
      };
    }

    if (cleanPath === '/admin/users/password-mode' && method === 'POST') {
      const targetMode = body.mode === 'BCRYPT' ? 'BCRYPT' : 'PLAIN';
      db.passwordMode = targetMode;
      db.users = db.users.map((u) => {
        const plain = u.plainPassword || (!String(u.password || '').startsWith('$2') ? u.password : 'password123');
        const fakeSalt = btoa(String(u.email || u.id) + '_sportzone_salt').replace(/[^a-zA-Z0-9]/g, '').slice(0, 22).padEnd(22, 'x');
        const fakeHash = btoa(String(plain) + '_' + String(u.id) + '_bcrypt_digest').replace(/[^a-zA-Z0-9./]/g, 'k').slice(0, 31).padEnd(31, '9');
        return {
          ...u,
          plainPassword: plain,
          password: targetMode === 'BCRYPT' ? `$2a$10$${fakeSalt}${fakeHash}` : plain,
        };
      });
      saveFallbackDB(db);
      return { passwordMode: targetMode, updatedCount: db.users.length };
    }

    if (cleanPath.match(/^\/admin\/users\/\d+\/status$/) && method === 'PATCH') {
      const targetId = parseInt(cleanPath.split('/')[3]);
      if (currentUser && targetId === currentUser.id && body.status !== 'ACTIVE') {
        throw new Error('Quản trị viên không thể tự khóa tài khoản của chính mình');
      }
      const idx = db.users.findIndex((u) => u.id === targetId);
      if (idx !== -1) {
        db.users[idx].status = body.status;
        saveFallbackDB(db);
        return { user: db.users[idx] };
      }
    }

    if (cleanPath === '/admin/venues' && method === 'GET') {
      return { venues: db.venues.map((v) => hydrateVenue(db, v)) };
    }

    if (cleanPath.match(/^\/admin\/venues\/\d+\/status$/) && method === 'PATCH') {
      const venueId = parseInt(cleanPath.split('/')[3]);
      const idx = db.venues.findIndex((v) => v.id === venueId);
      if (idx !== -1) {
        db.venues[idx].status = body.status;
        saveFallbackDB(db);
        return { venue: db.venues[idx] };
      }
    }

    // 11. MATCHES (LÊN KÈO & TÌM ĐỐI)
    if (cleanPath === '/matches' && method === 'GET') {
      let matches = [...(db.matches || [])];
      const sport = params.get('sport');
      const district = (params.get('district') || '').toLowerCase();
      const type = params.get('type');
      const level = (params.get('level') || '').toLowerCase();
      const status = params.get('status');
      const search = (params.get('search') || '').toLowerCase();

      if (sport && sport !== 'all') {
        matches = matches.filter((m) => m.sportSlug === sport);
      }
      if (district && district !== 'all') {
        matches = matches.filter((m) => (m.district || '').toLowerCase().includes(district));
      }
      if (type && type !== 'all') {
        matches = matches.filter((m) => m.matchType === type);
      }
      if (level && level !== 'all') {
        matches = matches.filter((m) => (m.level || '').toLowerCase().includes(level));
      }
      if (status && status !== 'all') {
        matches = matches.filter((m) => m.status === status);
      }
      if (search) {
        matches = matches.filter((m) =>
          (m.title && m.title.toLowerCase().includes(search)) ||
          (m.venueName && m.venueName.toLowerCase().includes(search)) ||
          (m.sportName && m.sportName.toLowerCase().includes(search)) ||
          (m.note && m.note.toLowerCase().includes(search))
        );
      }

      matches.sort((a, b) => new Date(b.createdAt || b.date) - new Date(a.createdAt || a.date));
      return { matches, total: matches.length };
    }

    if (cleanPath.match(/^\/matches\/\d+$/) && method === 'GET') {
      const matchId = parseInt(cleanPath.split('/')[2]);
      const match = (db.matches || []).find((m) => m.id === matchId);
      if (!match) throw new Error('Không tìm thấy thông tin kèo thể thao');
      return { match };
    }

    if (cleanPath === '/matches' && method === 'POST') {
      const matches = db.matches || [];
      const newId = matches.length > 0 ? Math.max(...matches.map((m) => m.id || 0)) + 1 : 1;
      const initialJoined = 1;
      const parsedNeeded = Number(body.neededCount) || 2;
      const newMatch = {
        id: newId,
        title: (body.title || '').trim(),
        sportSlug: body.sportSlug,
        sportName: body.sportName || (body.sportSlug === 'pickleball' ? 'Pickleball' : body.sportSlug === 'bong-da-mini' ? 'Bóng đá mini' : body.sportSlug === 'cau-long' ? 'Cầu lông' : body.sportSlug === 'tennis' ? 'Tennis' : body.sportSlug === 'bong-ro' ? 'Bóng rổ' : 'Thể thao'),
        sportIcon: body.sportIcon || (body.sportSlug === 'pickleball' ? '🏓' : body.sportSlug === 'bong-da-mini' ? '⚽' : body.sportSlug === 'cau-long' ? '🏸' : body.sportSlug === 'tennis' ? '🎾' : body.sportSlug === 'bong-ro' ? '🏀' : '🏆'),
        venueId: body.venueId ? Number(body.venueId) : null,
        venueName: (body.venueName || '').trim(),
        venueAddress: body.venueAddress || 'Đang cập nhật',
        district: body.district || 'Hà Nội',
        date: body.date,
        startTime: body.startTime,
        endTime: body.endTime,
        matchType: body.matchType || 'GHEP_NGUOI',
        level: body.level || 'Phong trào giao lưu',
        neededCount: parsedNeeded,
        joinedCount: initialJoined,
        maxCount: initialJoined + parsedNeeded,
        costType: body.costType || 'Chia đều tiền sân',
        creatorName: (body.creatorName || (currentUser ? currentUser.fullName : 'Người chơi')).trim(),
        creatorPhone: (body.creatorPhone || (currentUser ? currentUser.phone : '')).trim(),
        creatorAvatar: ((body.creatorName || (currentUser ? currentUser.fullName : 'SN')).trim().slice(0, 2).toUpperCase()),
        note: (body.note || 'Giao lưu rèn luyện sức khỏe, vui vẻ kết nối bạn chơi!').trim(),
        status: 'OPEN',
        participants: [
          {
            name: (body.creatorName || (currentUser ? currentUser.fullName : 'Chủ kèo')) + ' (Chủ kèo)',
            phone: body.creatorPhone || (currentUser ? currentUser.phone : ''),
            count: 1,
            joinedAt: new Date().toISOString()
          }
        ],
        createdAt: new Date().toISOString()
      };
      matches.unshift(newMatch);
      db.matches = matches;
      saveFallbackDB(db);
      return { match: newMatch };
    }

    if (cleanPath.match(/^\/matches\/\d+\/join$/) && method === 'POST') {
      const matchId = parseInt(cleanPath.split('/')[2]);
      const matches = db.matches || [];
      const idx = matches.findIndex((m) => m.id === matchId);
      if (idx === -1) throw new Error('Không tìm thấy kèo thể thao này');
      const match = matches[idx];
      if (match.status !== 'OPEN') throw new Error('Kèo này hiện đã đủ người hoặc đã đóng');
      const addCount = Number(body.count) || 1;
      const currentJoined = Number(match.joinedCount) || 0;
      const maxAllowed = Number(match.maxCount) || 4;
      if (currentJoined + addCount > maxAllowed) {
        throw new Error(`Kèo này chỉ còn thiếu ${maxAllowed - currentJoined} người/suất`);
      }
      match.participants = match.participants || [];
      match.participants.push({
        name: (body.name || (currentUser ? currentUser.fullName : 'Thành viên')).trim(),
        phone: (body.phone || (currentUser ? currentUser.phone : '')).trim(),
        count: addCount,
        note: (body.note || '').trim(),
        joinedAt: new Date().toISOString()
      });
      match.joinedCount = currentJoined + addCount;
      match.neededCount = Math.max(0, maxAllowed - match.joinedCount);
      if (match.joinedCount >= maxAllowed) {
        match.status = 'FULL';
      }
      matches[idx] = match;
      db.matches = matches;
      saveFallbackDB(db);
      return { match };
    }

    if (cleanPath.match(/^\/matches\/\d+\/cancel$/) && method === 'POST') {
      const matchId = parseInt(cleanPath.split('/')[2]);
      const matches = db.matches || [];
      const idx = matches.findIndex((m) => m.id === matchId);
      if (idx === -1) throw new Error('Không tìm thấy kèo');
      matches[idx].status = 'CANCELLED';
      db.matches = matches;
      saveFallbackDB(db);
      return { match: matches[idx] };
    }

    return {};
  },
};

window.api = api;

