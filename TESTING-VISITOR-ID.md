# Visitor ID System - Testing Guide

## Quick Start Test

```bash
# Start development server
npm run dev

# Navigate to: http://localhost:3000/?view=visitor
```

## Test Scenarios

### Scenario 1: Complete Quiz Flow
**Goal:** Verify complete quiz → ID creation flow works

**Steps:**
1. Click "はじめる" (Start)
2. Enter name: "テスト太郎"
3. Answer all quiz questions:
   - Motivation-1: Select any option
   - Continue answering for all 4 categories
4. Review screen: Verify all 4 traits shown
5. Click "IDのQRを発行する"
6. ✓ Verify:
   - Visitor ID code generated (e.g., "ABC123XYZ")
   - QR code displayed
   - Hanakotaba (flower language) generated
   - Flowers list shown

### Scenario 2: Back Button Navigation
**Goal:** Verify back button works at each step

**Steps:**
1. Start quiz
2. At question screen: Click "← 戻る" (Back)
3. ✓ Should return to previous screen
4. Continue backwards to opening screen

### Scenario 3: Name Input Validation
**Goal:** Verify name field works with various inputs

**Test Cases:**
- Empty name: "次へ" button disabled ✓
- Japanese characters: "日本語名前" ✓
- Emoji: "名前😊" ✓
- Max length (16 chars): Works ✓
- Over max length: Truncated ✓

### Scenario 4: Browser Recovery (LocalStorage)
**Goal:** Verify quiz progress saved/recoverable

**Steps:**
1. Start quiz, answer 2 questions
2. Refresh browser
3. ✓ Should show recovery prompt
4. Continue from where you left off

### Scenario 5: QR Code Scan
**Goal:** Verify QR code links to correct data

**Steps:**
1. Complete quiz and generate ID
2. Use phone camera or QR reader to scan
3. ✓ Should open: `/?view=visitor&code=ABC123XYZ`
4. Verify visitor data loads correctly

### Scenario 6: Multiple IDs
**Goal:** Verify creating multiple visitor IDs works

**Steps:**
1. Complete flow, generate ID #1
2. Click "もう一度作成"
3. Enter different name: "テスト次郎"
4. Answer quiz differently
5. Generate ID #2
6. ✓ Both should have different codes
7. Verify both load correctly

## Unit Test Cases

### Quiz Questions Validation
```javascript
// test: id-quiz.ts
describe("quizQuestions", () => {
  test("All questions should have valid structure", () => {
    // Each question should have:
    // - category (motivation/interest/action/quality)
    // - prompt (string)
    // - options (array with label and either next or result)
  });

  test("All options should lead to valid next question or result", () => {
    // Following any option path should eventually reach a result
  });

  test("All quiz categories should have exactly 1 root question", () => {
    // motivation-1, interest-1, action-1, quality-1 should exist
  });
});
```

### Entrance Component Tests
```javascript
// test: experience-parts.tsx:Entrance
describe("Entrance Component", () => {
  test("Should start in 'opening' screen", () => {
    // Initial render shows opening screen
  });

  test("Should navigate: opening → name → question flow", () => {
    // Click "はじめる" → shows name input
  });

  test("Should collect all 4 category selections", () => {
    // After 4 categories, should show review screen
  });

  test("Should validate name input (not empty)", () => {
    // 次へ button disabled when name empty
  });

  test("Should call onCreate callback when submitted", () => {
    // After creating ID and clicking submit
  });

  test("Should handle API errors gracefully", () => {
    // Show error message if /api/visits fails
  });

  test("Should validate quiz answers format", () => {
    // Wrong selection format should not proceed
  });
});
```

## API Integration Tests

### POST /api/visits
```bash
# Test: Create new visitor ID
curl -X POST http://localhost:3000/api/visits \
  -H "Content-Type: application/json" \
  -d '{
    "selections": {
      "motivation": "inquiry",
      "interest": "people",
      "action": "intuitive",
      "quality": "ideas"
    },
    "name": "テスト太郎",
    "requestKey": "uuid-123"
  }'

# Expected Response (200):
{
  "visit": {
    "id": "uuid",
    "code": "ABC123XYZ",
    "selections": { ... },
    "visitorName": "テスト太郎",
    "hanakotaba": "花言葉text",
    "flowers": "flower names"
  }
}

# Test: Invalid selections
curl -X POST http://localhost:3000/api/visits \
  -H "Content-Type: application/json" \
  -d '{
    "selections": {
      "motivation": "INVALID"  # Wrong value
    },
    "name": "テスト太郎",
    "requestKey": "uuid-123"
  }'

# Expected Response (400):
{
  "error": "Invalid selections"
}

# Test: Idempotency (same requestKey)
# First request returns code: ABC123XYZ
# Second request with same requestKey should return same code
```

### GET /api/visits/[code]
```bash
# Test: Get existing visitor
curl http://localhost:3000/api/visits/ABC123XYZ

# Expected Response (200):
{
  "visit": {
    "id": "uuid",
    "code": "ABC123XYZ",
    "selections": { ... },
    "visitorName": "テスト太郎",
    "hanakotaba": "花言葉text",
    "flowers": "flower names"
  }
}

# Test: Non-existent visitor
curl http://localhost:3000/api/visits/NONEXISTENT

# Expected Response (404):
{
  "error": "来場者IDが見つかりません。"
}
```

## Edge Cases & Error Handling

### Test Cases
1. **Invalid selections:**
   - Missing category: `{ motivation: "inquiry" }` → Should reject
   - Wrong value: `{ motivation: "INVALID", ... }` → Should reject
   - Null/undefined values → Should reject

2. **Name validation:**
   - Empty: `""` → Button disabled
   - Whitespace only: `"   "` → Button disabled
   - Very long: `"a".repeat(100)` → Truncated to 16

3. **Network errors:**
   - API timeout → Show "通信できませんでした。"
   - Invalid JSON response → Show parse error
   - Server 500 error → Show "通信できませんでした。"

4. **Browser constraints:**
   - LocalStorage full → Graceful degradation
   - IndexedDB not available → Works without persistence
   - Mixed content HTTPS/HTTP → Handle correctly

5. **Concurrency:**
   - Multiple quiz flows at same time → Each generates unique ID
   - Rapid submissions → Idempotency key prevents duplicates

## Performance Testing

```bash
# Test: Response time for ID creation
# Should be < 2 seconds for typical requests

# Test: QR code generation
# Should complete < 500ms

# Test: Flower artwork rendering
# Should complete < 1000ms

# Load test: 100 concurrent quiz completions
# Should handle without errors
```

## Browser Compatibility

| Browser | Version | Status | Notes |
|---------|---------|--------|-------|
| Chrome | Latest | ✓ | Fully supported |
| Safari | Latest | ✓ | Fully supported |
| Firefox | Latest | ✓ | Fully supported |
| Edge | Latest | ✓ | Fully supported |
| IE 11 | - | ❌ | Not supported (requires fetch, crypto.randomUUID) |

## Mobile Testing

**Devices to Test:**
- iPhone 12/14/15
- Android (Samsung, Pixel)
- Tablet (iPad)

**Test Cases:**
1. Landscape/portrait orientation
2. Touch input for buttons
3. QR code display on small screens
4. Keyboard handling (name input)

## Accessibility Testing

```bash
# Test: Keyboard navigation
# Should be able to complete entire quiz using Tab/Enter only

# Test: Screen reader
# All text should be readable by screen readers
# Form labels should be associated with inputs

# Test: Color contrast
# All text should meet WCAG AA standards
# Buttons should be distinguishable

# Test: Focus management
# Focus should move logically through the flow
```

## Test Data Examples

### Valid Test Selections
```javascript
// Profile 1: Creative Expresser
const profile1 = {
  motivation: "expression",
  interest: "aesthetics",
  action: "intuitive",
  quality: "expression"
};

// Profile 2: Technical Thinker
const profile2 = {
  motivation: "inquiry",
  interest: "technology",
  action: "analytical",
  quality: "design"
};

// Profile 3: People-Focused Helper
const profile3 = {
  motivation: "contribution",
  interest: "people",
  action: "dialogue",
  quality: "realization"
};
```

## Regression Tests

After any changes to this system, verify:

```bash
# 1. Quiz questions still have correct structure
npm test id-quiz

# 2. Entrance component still works
npm test experience-parts

# 3. API endpoints respond correctly
npm test api/visits

# 4. Database schema matches
npm test db-schema

# 5. Flower assignment still works
npm test flower-backfill

# 6. QR code generation still works
npm test visitor-qr

# Full suite
npm test -- visitor
```

## Checklist Before Handoff

- [ ] All quiz questions display correctly
- [ ] Quiz flow navigates properly
- [ ] Name input validates correctly
- [ ] API creates visitor ID
- [ ] Hanakotaba generated successfully
- [ ] Flowers assigned correctly
- [ ] QR code generates and can be scanned
- [ ] Back button works at all steps
- [ ] No console errors
- [ ] No dependency on student-profiles.mjs
- [ ] No dependency on second-chapter system
- [ ] Mobile layout works correctly
- [ ] Keyboard navigation works
- [ ] Browser compatibility verified
- [ ] Performance acceptable (< 2s per ID)

---

**Last Updated:** 2026-12-08
