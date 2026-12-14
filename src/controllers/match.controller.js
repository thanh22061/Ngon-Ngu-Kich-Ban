const fs = require('fs');
const path = require('path');
const ApiError = require('../utils/apiError');
const ApiResponse = require('../utils/apiResponse');
const { ROLES } = require('../config/roles');

const MATCHES_FILE = path.join(__dirname, '../data/matches.json');

// Helper đọc danh sách kèo từ file JSON
function readMatches() {
  try {
    if (!fs.existsSync(MATCHES_FILE)) {
      fs.writeFileSync(MATCHES_FILE, '[]', 'utf8');
      return [];
    }
    const data = fs.readFileSync(MATCHES_FILE, 'utf8');
    return JSON.parse(data || '[]');
  } catch (error) {
    console.error('Error reading matches.json:', error);
    return [];
  }
}

// Helper ghi danh sách kèo vào file JSON
function writeMatches(matches) {
  try {
    fs.writeFileSync(MATCHES_FILE, JSON.stringify(matches, null, 2), 'utf8');
    return true;
  } catch (error) {
    console.error('Error writing matches.json:', error);
    return false;
  }
}

/**
 * GET /api/v1/matches
 * Lấy danh sách kèo kèm bộ lọc
 */
async function listMatches(req, res, next) {
  try {
    const { sport, district, type, level, status, search } = req.query;
    let matches = readMatches();

    if (sport && sport !== 'all') {
      matches = matches.filter(m => m.sportSlug === sport);
    }

    if (district && district !== 'all') {
      matches = matches.filter(m => (m.district || '').toLowerCase().includes(district.toLowerCase()));
    }

    if (type && type !== 'all') {
      matches = matches.filter(m => m.matchType === type);
    }

    if (level && level !== 'all') {
      matches = matches.filter(m => (m.level || '').toLowerCase().includes(level.toLowerCase()));
    }

    if (status && status !== 'all') {
      matches = matches.filter(m => m.status === status);
    }

    if (search && search.trim() !== '') {
      const q = search.trim().toLowerCase();
      matches = matches.filter(m => 
        (m.title && m.title.toLowerCase().includes(q)) ||
        (m.venueName && m.venueName.toLowerCase().includes(q)) ||
        (m.sportName && m.sportName.toLowerCase().includes(q)) ||
        (m.note && m.note.toLowerCase().includes(q))
      );
    }

    // Sắp xếp kèo mới nhất lên trước
    matches.sort((a, b) => new Date(b.createdAt || b.date) - new Date(a.createdAt || a.date));

    return ApiResponse.success(res, {
      matches,
      total: matches.length
    }, 'Lấy danh sách kèo giao lưu thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/matches/:id
 * Xem chi tiết 1 kèo
 */
async function getMatchById(req, res, next) {
  try {
    const { id } = req.params;
    const matches = readMatches();
    const match = matches.find(m => String(m.id) === String(id));

    if (!match) {
      return next(ApiError.notFound('Không tìm thấy thông tin kèo thể thao'));
    }

    return ApiResponse.success(res, { match }, 'Lấy chi tiết kèo thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/matches
 * Tạo kèo giao lưu mới
 */
async function createMatch(req, res, next) {
  try {
    const {
      title,
      sportSlug,
      sportName,
      sportIcon,
      venueId,
      venueName,
      venueAddress,
      district,
      date,
      startTime,
      endTime,
      matchType,
      level,
      neededCount,
      costType,
      creatorName,
      creatorPhone,
      note
    } = req.body;

    if (!title || !sportSlug || !venueName || !date || !startTime || !endTime || !creatorPhone) {
      return next(ApiError.badRequest('Vui lòng điền đầy đủ thông tin bắt buộc (Tiêu đề, Môn thể thao, Cụm sân, Ngày giờ và Số điện thoại liên hệ)'));
    }

    const matches = readMatches();
    const newId = matches.length > 0 ? Math.max(...matches.map(m => Number(m.id) || 0)) + 1 : 1;

    const initialJoined = 1; // Chủ kèo đã là 1 người
    const defaultNeeded = matchType === 'TIM_DOI_THU' ? 1 : 2;
    const parsedNeeded = neededCount === undefined || neededCount === null || neededCount === ''
      ? defaultNeeded
      : Number(neededCount);
    if (!Number.isInteger(parsedNeeded) || parsedNeeded < 1) {
      return next(ApiError.badRequest('Số lượng người cần tìm phải là số nguyên dương (>= 1)'));
    }
    const max = initialJoined + parsedNeeded;

    const newMatch = {
      id: newId,
      creatorId: req.user ? req.user.id : null,
      title: title.trim(),
      sportSlug: sportSlug.trim(),
      sportName: sportName || (sportSlug === 'pickleball' ? 'Pickleball' : sportSlug === 'bong-da-mini' ? 'Bóng đá mini' : sportSlug === 'cau-long' ? 'Cầu lông' : 'Thể thao'),
      sportIcon: sportIcon || (sportSlug === 'pickleball' ? '🏓' : sportSlug === 'bong-da-mini' ? '⚽' : sportSlug === 'cau-long' ? '🏸' : '🏆'),
      venueId: venueId ? Number(venueId) : null,
      venueName: venueName.trim(),
      venueAddress: venueAddress || 'Đang cập nhật',
      district: district || 'Hà Nội',
      date: date.trim(),
      startTime: startTime.trim(),
      endTime: endTime.trim(),
      matchType: matchType || 'GHEP_NGUOI',
      level: level || 'Phong trào giao lưu',
      neededCount: parsedNeeded,
      joinedCount: initialJoined,
      maxCount: max,
      costType: costType || 'Chia đều tiền sân',
      creatorName: creatorName ? creatorName.trim() : 'Người dùng',
      creatorPhone: creatorPhone.trim(),
      creatorAvatar: (creatorName ? creatorName.trim().slice(0, 2).toUpperCase() : 'SN'),
      note: note ? note.trim() : 'Giao lưu rèn luyện sức khỏe, vui vẻ kết nối bạn chơi!',
      status: 'OPEN',
      participants: [
        {
          name: (creatorName || 'Chủ kèo') + ' (Chủ kèo)',
          phone: creatorPhone,
          count: 1,
          joinedAt: new Date().toISOString()
        }
      ],
      createdAt: new Date().toISOString()
    };

    matches.unshift(newMatch);
    writeMatches(matches);

    return ApiResponse.created(res, { match: newMatch }, 'Đăng kèo giao lưu thành công');
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/matches/:id/join
 * Tham gia vào kèo có sẵn
 */
async function joinMatch(req, res, next) {
  try {
    const { id } = req.params;
    const { name, phone, count, note } = req.body;

    if (!name || !phone) {
      return next(ApiError.badRequest('Vui lòng cung cấp họ tên và số điện thoại liên hệ'));
    }

    const matches = readMatches();
    const index = matches.findIndex(m => String(m.id) === String(id));

    if (index === -1) {
      return next(ApiError.notFound('Kèo thể thao này không tồn tại hoặc đã bị hủy'));
    }

    const match = matches[index];

    if (match.status !== 'OPEN') {
      return next(ApiError.badRequest('Kèo này hiện đã đủ người hoặc đã đóng đăng ký'));
    }

    const addCount = count === undefined || count === null || count === '' ? 1 : Number(count);
    if (!Number.isInteger(addCount) || addCount < 1) {
      return next(ApiError.badRequest('Số lượng người tham gia phải là số nguyên dương (>= 1)'));
    }
    const currentJoined = Number(match.joinedCount) || 0;
    const maxAllowed = Number(match.maxCount) || (currentJoined + Number(match.neededCount) || 4);

    if (currentJoined + addCount > maxAllowed) {
      return next(ApiError.badRequest(`Kèo này chỉ còn thiếu ${maxAllowed - currentJoined} người/suất nữa`));
    }

    match.participants = match.participants || [];
    match.participants.push({
      name: name.trim(),
      phone: phone.trim(),
      count: addCount,
      note: note ? note.trim() : '',
      joinedAt: new Date().toISOString()
    });

    match.joinedCount = currentJoined + addCount;
    match.neededCount = Math.max(0, maxAllowed - match.joinedCount);

    if (match.joinedCount >= maxAllowed) {
      match.status = 'FULL';
    }

    matches[index] = match;
    writeMatches(matches);

    return ApiResponse.success(res, { match }, 'Tham gia kèo thành công! Đội trưởng sẽ liên hệ với bạn sớm nhất.');
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/matches/:id/cancel
 * Hủy kèo (chỉ chủ kèo)
 */
async function cancelMatch(req, res, next) {
  try {
    const { id } = req.params;
    const { phone } = req.body;

    const matches = readMatches();
    const index = matches.findIndex(m => String(m.id) === String(id));

    if (index === -1) {
      return next(ApiError.notFound('Không tìm thấy kèo'));
    }

    const match = matches[index];
    const isAdmin = req.user && req.user.role === ROLES.ADMIN;
    const isCreatorById = match.creatorId != null && req.user && Number(match.creatorId) === Number(req.user.id);
    const isCreatorByPhone =
      match.creatorId == null &&
      phone &&
      match.creatorPhone &&
      match.creatorPhone === String(phone).trim();

    if (!isAdmin && !isCreatorById && !isCreatorByPhone) {
      return next(ApiError.forbidden('Chỉ người tạo kèo mới có quyền hủy kèo này'));
    }

    matches[index].status = 'CANCELLED';
    writeMatches(matches);

    return ApiResponse.success(res, { match: matches[index] }, 'Đã hủy kèo thành công');
  } catch (error) {
    next(error);
  }
}

module.exports = {
  listMatches,
  getMatchById,
  createMatch,
  joinMatch,
  cancelMatch
};

