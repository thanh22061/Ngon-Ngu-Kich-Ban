const test = require('node:test');
const assert = require('node:assert/strict');

const { createChatContext } = require('../src/services/chatContext');

test('buildSystemPrompt chứa quy tắc tĩnh, chính sách từ shared/paymentPolicy và bọc dữ liệu trong <data>', async () => {
  let dbCalls = 0;
  const mockDb = {
    sport: { findMany: async () => { dbCalls += 1; return [{ name: 'Bóng đá' }, { name: 'Cầu lông' }]; } },
    venue: {
      findMany: async () => [
        { id: 1, name: 'Sân A', district: 'Quận 1', amenities: ['Wifi', 'Giữ xe'] },
        { id: 2, name: 'Sân B', district: 'Quận 7', amenities: ['Wifi'] },
      ],
    },
    coupon: {
      findMany: async () => [{ code: 'SPORT10', discountType: 'PERCENT', discountValue: 10 }],
    },
  };

  const ctx = createChatContext({ db: mockDb, ttlMinutes: 15, maxCatalogChars: 3000 });
  const prompt1 = await ctx.buildSystemPrompt({ isAuthenticated: false });
  const prompt2 = await ctx.buildSystemPrompt({ isAuthenticated: true });

  assert.equal(dbCalls, 1, 'Danh mục công khai phải được cache');
  assert.ok(prompt1.includes('SportZone'));
  assert.ok(prompt1.includes('<data>'));
  assert.ok(prompt1.includes('</data>'));
  assert.ok(prompt1.includes('Bóng đá'));
  assert.ok(prompt1.includes('SPORT10'));
  assert.ok(prompt2.includes('đã đăng nhập'));
});

test('buildSystemPrompt rút gọn danh sách sân khi vượt maxCatalogChars', async () => {
  const manyVenues = Array.from({ length: 100 }, (_, i) => ({
    id: i + 1,
    name: `Cụm sân thể thao rất dài số ${i + 1} tại Thành phố Hồ Chí Minh`,
    district: `Quận ${(i % 10) + 1}`,
    amenities: ['Wifi', 'Nước uống'],
  }));
  const mockDb = {
    sport: { findMany: async () => [{ name: 'Bóng đá' }] },
    venue: { findMany: async () => manyVenues },
    coupon: { findMany: async () => [] },
  };

  const ctx = createChatContext({ db: mockDb, maxCatalogChars: 600 });
  const prompt = await ctx.buildSystemPrompt({ isAuthenticated: false });

  assert.ok(prompt.includes('searchVenues'));
  assert.ok(!prompt.includes('Cụm sân thể thao rất dài số 99'));
});
