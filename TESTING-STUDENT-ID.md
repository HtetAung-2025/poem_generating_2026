# Student ID & 第二章 (Second Chapter) System - Testing Guide

## Quick Start Test

```bash
# Start development server
npm run dev

# 1. Create a visitor first (see TESTING-VISITOR-ID.md)
# 2. Navigate to: http://localhost:3000/?view=booth&code=ABC123XYZ
# 3. Should show matched students
```

## Test Scenarios

### Scenario 1: Student Admin Setup
**Goal:** Verify student database is populated correctly

**Steps:**
1. Access admin panel: `http://localhost:3000/admin/students`
2. Enter staff password: (provided by project lead)
3. ✓ Verify:
   - Student list displays (K01-K60)
   - Each student shows code, name, booth
   - Selection status shows (complete or temporary)

### Scenario 2: Edit Student Selections
**Goal:** Verify student profile editing works

**Steps:**
1. In admin panel, click on a student
2. See current selections for 4 categories
3. Change one selection (e.g., motivation)
4. Click save
5. ✓ Verify:
   - Selection saved in database
   - Page updates to show new value
   - Hanakotaba/flowers reset (invalidated)
   - Temporary flag cleared

### Scenario 3: Visitor Matching
**Goal:** Verify matching algorithm works correctly

**Setup:**
1. Create visitor with specific selections (see TESTING-VISITOR-ID.md)
   - E.g., motivation: "inquiry", interest: "people"
2. Ensure at least 10 students have valid selections

**Steps:**
1. Navigate to booth view: `/?view=booth&code=ABC123XYZ`
2. ✓ Verify:
   - 1-3 students displayed as matches
   - Scores calculated correctly
   - Reasons provided for matches

**Manual Verification:**
```javascript
// Open browser console and check:
secondChapterCandidates(
  { motivation: "inquiry", interest: "people", ... },
  studentList,
  false,  // excludeTemporary
  Math.random
);

// Should return candidates array with:
// - studentCode, studentName
// - selections matching student profile
// - reason explaining the match
// - profileIntroduction describing the student
```

### Scenario 4: Matching Algorithm Accuracy
**Goal:** Verify students ranked correctly

**Test Case:**
```
Visitor: 
- motivation: "inquiry"
- interest: "people"
- action: "intuitive"
- quality: "ideas"

Student A:
- motivation: "inquiry"     ✓ Match! (+1)
- interest: "people"        ✓ Match! (+1)
- action: "dialogue"        
- quality: "ideas"
Score: 2 (highest affinity)

Student B:
- motivation: "change"      
- interest: "aesthetics"    
- action: "intuitive"       
- quality: "ideas"
Score: 0 (no affinity, matched by quality trait)

Result: Student A should rank higher
```

**Steps:**
1. Create visitor with known selections
2. Ensure students with high affinity exist
3. Run matching algorithm
4. ✓ Verify high-affinity students appear first

### Scenario 5: Temporary Student Handling
**Goal:** Verify temporary/demo data works

**Steps:**
1. Admin panel: Toggle "include temporary" option
2. With temporary enabled: Should see more students
3. Without temporary: Should see fewer students
4. ✓ Verify:
   - Temporary flag shown correctly
   - Demo data works for testing
   - Real data not affected

### Scenario 6: Student Display on Booth View
**Goal:** Verify matched students display correctly

**Steps:**
1. View booth: `/?view=booth&code=ABC123XYZ`
2. ✓ Verify each matched student shows:
   - Student name
   - Booth number
   - 4 category traits with values
   - ID figure (visual representation)
   - QR code for student profile

### Scenario 7: Second Chapter Experience
**Goal:** Verify second chapter flow works

**Steps:**
1. Click on matched student
2. ✓ Verify:
   - Student introduction shown
   - Match reason explained
   - Poem generation starts
   - Flower artwork displays
   - Receipt shows correctly

## Unit Test Cases

### secondChapterCandidates Function
```javascript
describe("secondChapterCandidates", () => {
  test("Should accept valid visitor selections", () => {
    const selections = {
      motivation: "inquiry",
      interest: "people",
      action: "intuitive",
      quality: "ideas"
    };
    // Should not throw
    const candidates = secondChapterCandidates(selections, students);
    expect(candidates).toBeDefined();
  });

  test("Should reject invalid visitor selections", () => {
    const invalid = { motivation: "INVALID" };
    expect(() => {
      secondChapterCandidates(invalid, students);
    }).toThrow("Invalid visitor selections");
  });

  test("Should return array of 0-3 students", () => {
    const candidates = secondChapterCandidates(selections, students);
    expect(candidates.length).toBeLessThanOrEqual(3);
    expect(Array.isArray(candidates)).toBe(true);
  });

  test("Should score by shared motivation/interest", () => {
    // Create students with varying affinity
    const highAffinity = {
      name: "High",
      selections: {
        motivation: selections.motivation, // Match
        interest: selections.interest,     // Match
        action: "different",
        quality: "different"
      }
    };
    
    const lowAffinity = {
      name: "Low",
      selections: {
        motivation: "different",
        interest: "different",
        action: "different",
        quality: "different"
      }
    };
    
    const candidates = secondChapterCandidates(
      selections,
      [highAffinity, lowAffinity]
    );
    
    // High affinity should rank higher
    expect(candidates[0].studentName).toBe("High");
  });

  test("Should diversify by action/quality pattern", () => {
    // Create 10 students all with high affinity
    // but different action/quality combinations
    const students = [...];
    const candidates = secondChapterCandidates(selections, students);
    
    // Should select diverse patterns, not duplicates
    expect(candidates.length).toBeGreaterThan(1);
    
    // Check no two have same action+quality
    const patterns = new Set();
    for (const candidate of candidates) {
      const pattern = `${candidate.selections.action}:${candidate.selections.quality}`;
      expect(patterns.has(pattern)).toBe(false);
      patterns.add(pattern);
    }
  });

  test("Should include reason for each match", () => {
    const candidates = secondChapterCandidates(selections, students);
    for (const candidate of candidates) {
      expect(candidate.reason).toBeTruthy();
      expect(candidate.reason.length).toBeGreaterThan(0);
    }
  });

  test("Should handle randomization correctly", () => {
    // With fixed RNG seed, should get reproducible results
    const rng = () => 0.5; // Fixed seed
    const result1 = secondChapterCandidates(selections, students, false, rng);
    const result2 = secondChapterCandidates(selections, students, false, rng);
    
    expect(result1[0].studentCode).toBe(result2[0].studentCode);
  });

  test("Should respect includeTemporary flag", () => {
    const studentsWithTemp = [
      { name: "Real", selectionsTemporary: false, selections: validSelections },
      { name: "Demo", selectionsTemporary: true, selections: validSelections }
    ];
    
    const withoutTemp = secondChapterCandidates(selections, studentsWithTemp, false);
    const withTemp = secondChapterCandidates(selections, studentsWithTemp, true);
    
    expect(withoutTemp.length).toBeLessThanOrEqual(withTemp.length);
  });
});
```

### Student Selections Validation
```javascript
describe("validStudentSelections", () => {
  test("Should accept valid selections", () => {
    const valid = {
      motivation: "inquiry",
      interest: "people",
      action: "intuitive",
      quality: "ideas"
    };
    expect(validStudentSelections(valid)).toBe(true);
  });

  test("Should reject invalid motivation", () => {
    const invalid = {
      motivation: "INVALID",
      interest: "people",
      action: "intuitive",
      quality: "ideas"
    };
    expect(validStudentSelections(invalid)).toBe(false);
  });

  test("Should reject missing category", () => {
    const incomplete = {
      motivation: "inquiry",
      interest: "people",
      action: "intuitive"
      // Missing quality
    };
    expect(validStudentSelections(incomplete)).toBe(false);
  });

  test("Should reject non-object input", () => {
    expect(validStudentSelections("invalid")).toBe(false);
    expect(validStudentSelections(null)).toBe(false);
    expect(validStudentSelections([])).toBe(false);
  });

  test("Should validate all category options", () => {
    // Test each valid option
    studentCategories.forEach(({ id, choices }) => {
      choices.forEach(([optionKey]) => {
        const selections = {
          motivation: "inquiry",
          interest: "people",
          action: "intuitive",
          quality: "ideas",
          [id]: optionKey
        };
        expect(validStudentSelections(selections)).toBe(true);
      });
    });
  });
});
```

## API Integration Tests

### Admin API: List Students
```bash
# Test: List all students
curl -X GET http://localhost:3000/api/admin/students \
  -H "X-Student-Admin-Password: your-secure-password"

# Expected Response (200):
{
  "students": [
    {
      "code": "K01",
      "name": "Student Name",
      "booth": "A-1",
      "selections": {
        "motivation": "inquiry",
        "interest": "people",
        "action": "intuitive",
        "quality": "ideas"
      },
      "selectionsTemporary": false
    },
    ...
  ]
}

# Test: Wrong password
curl -X GET http://localhost:3000/api/admin/students \
  -H "X-Student-Admin-Password: WRONG_PASSWORD"

# Expected Response (401):
{
  "error": "スタッフ用パスワードを確認してください。"
}

# Test: Missing password header
curl -X GET http://localhost:3000/api/admin/students

# Expected Response (401):
{
  "error": "スタッフ用パスワードを確認してください。"
}
```

### Admin API: Update Student
```bash
# Test: Update selections
curl -X PATCH http://localhost:3000/api/admin/students/K01 \
  -H "X-Student-Admin-Password: your-secure-password" \
  -H "Content-Type: application/json" \
  -d '{
    "selections": {
      "motivation": "creation",
      "interest": "aesthetics",
      "action": "intuitive",
      "quality": "expression"
    }
  }'

# Expected Response (200):
{
  "student": {
    "code": "K01",
    "name": "Student Name",
    "booth": "A-1",
    "selections": { ... },
    "selectionsTemporary": false
  }
}

# Test: Invalid selections
curl -X PATCH http://localhost:3000/api/admin/students/K01 \
  -H "X-Student-Admin-Password: your-secure-password" \
  -H "Content-Type: application/json" \
  -d '{
    "selections": {
      "motivation": "INVALID"
    }
  }'

# Expected Response (400):
{
  "error": "4つのカテゴリから1つずつ選んでください。"
}

# Test: Nonexistent student
curl -X PATCH http://localhost:3000/api/admin/students/K99 \
  -H "X-Student-Admin-Password: your-secure-password" \
  -H "Content-Type: application/json" \
  -d '{ "selections": { ... } }'

# Expected Response (404):
{
  "error": "学生IDが見つかりません。"
}
```

### Visitor Integration API
```bash
# Test: Get second chapter candidates for visitor
curl http://localhost:3000/api/visits/ABC123XYZ/second-chapter

# Expected Response (200):
[
  {
    "studentCode": "K01",
    "studentName": "Student Name",
    "studentBooth": "A-1",
    "selections": { ... },
    "temporary": false,
    "reason": "Match reason",
    "profileIntroduction": "Student description"
  },
  ...
]

# Test: Nonexistent visitor
curl http://localhost:3000/api/visits/NONEXISTENT/second-chapter

# Expected Response (404):
{
  "error": "来場者IDが見つかりません。"
}
```

## Edge Cases & Error Handling

### Test Cases
1. **Student Selection Edge Cases:**
   - Exactly 1 student with valid selections → Return 1 student
   - 0 students with valid selections → Return empty array
   - 100+ students → Select best 1-3

2. **Matching Algorithm Edge Cases:**
   - Visitor selections all match one student → That student wins
   - Visitor selections match none → Rank by quality trait
   - Multiple students with identical score → Select diverse patterns

3. **Admin Edge Cases:**
   - Update same student twice rapidly → Both succeed
   - Very long student name → Handle gracefully
   - Student code invalid (not K01-K60) → Reject with 404

4. **Data Integrity:**
   - Database transaction failure → Rollback, show error
   - Student deleted mid-flow → Handle gracefully
   - Corrupted selections JSON → Validation catches it

## Performance Testing

```bash
# Test: Matching algorithm with 1000 students
# Should complete < 100ms

# Test: Admin list with 1000 students
# Should complete < 500ms

# Test: Password validation
# Should use constant-time comparison (not leak timing info)

# Load test: 50 concurrent matching requests
# Should handle without errors
```

## Database Integrity Tests

```bash
# Verify all students have:
✓ Unique code (K01-K60)
✓ Non-null name
✓ Valid selections (or selectionsTemporary=true)
✓ Valid booth reference

# Verify data types:
✓ code: string (5 chars, format K##)
✓ name: string
✓ selections: JSON object with 4 keys
✓ selectionsTemporary: boolean
✓ hanakotaba: string | null
✓ flowers: string | null
```

## Security Tests

### Password Validation
```bash
# Test: Timing attack resistance
# Two requests with correct and incorrect passwords
# Should take same time (constant-time comparison)

# Test: Password length enforcement
# Password < 16 chars → Should reject with 503

# Test: Password special characters
# Should handle all ASCII special characters safely
```

## Regression Tests

After any changes to this system, verify:

```bash
# 1. Matching algorithm still works
npm test second-chapter

# 2. Student validation still works
npm test student-profiles

# 3. Admin API still works
npm test admin/students

# 4. Database schema matches
npm test db-schema

# Full suite
npm test -- student
```

## Test Data Setup

### Sample Students (K01-K10)
```javascript
const sampleStudents = [
  {
    code: "K01",
    name: "探究心の強い研究者",
    booth: "A-1",
    selections: {
      motivation: "inquiry",
      interest: "technology",
      action: "analytical",
      quality: "insight"
    }
  },
  {
    code: "K02",
    name: "表現力豊かなクリエイター",
    booth: "A-2",
    selections: {
      motivation: "expression",
      interest: "aesthetics",
      action: "intuitive",
      quality: "refinement"
    }
  },
  // ... more samples
];
```

### Sample Visitor Matching Test
```javascript
// High affinity match
const visitor = {
  motivation: "inquiry",
  interest: "technology",
  action: "analytical",
  quality: "insight"
};

// Should match K01 with score 2
const candidates = secondChapterCandidates(visitor, sampleStudents);
expect(candidates[0].studentCode).toBe("K01");
```

## Checklist Before Handoff

- [ ] Admin panel loads and authenticates
- [ ] Student list displays correctly
- [ ] Can edit individual student selections
- [ ] Matching algorithm produces 1-3 results
- [ ] High affinity students rank higher
- [ ] Diversity selection works (no duplicates patterns)
- [ ] Matching reasons displayed correctly
- [ ] Student profiles show all 4 traits
- [ ] Admin password validation works
- [ ] No console errors
- [ ] No dependency on visitor system (except read-only API)
- [ ] Mobile layout works correctly
- [ ] Performance acceptable (< 100ms matching)
- [ ] Database integrity verified
- [ ] Security testing passed
- [ ] All test cases pass

---

**Last Updated:** 2026-12-08
