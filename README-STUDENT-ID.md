# Student ID & 第二章 (Second Chapter) System

## Overview

This system manages student profiles and matches them with visitors using the Second Chapter feature. This system is **independent** and can be maintained separately from the Visitor ID system, though it integrates with it at defined boundaries.

## Key Components

### Frontend Components
- **`app/experience-parts.tsx:StudentBooths`** - Display matched student information
- **`app/second-chapter.tsx`** - Main Second Chapter experience UI
  - Shows matched student
  - Displays poetry generation
  - Shows flower artwork

### Admin Interface
- **`app/admin/students/`** - Admin panel for managing student profiles
  - List all students
  - Edit student selections
  - Manage temporary student data

### Backend Logic
- **`lib/student-profiles.mjs`** - Student category definitions and validation
  - 4 categories: motivation, interest, action, quality
  - Different choices than visitor system
  - Validation functions

- **`lib/second-chapter.mjs`** - Student matching algorithm
  - `secondChapterCandidates()` - Core matching logic
  - Ranks students by affinity to visitor selections
  - Selects diverse group (by action & quality patterns)

- **`lib/student-admin.ts`** - Admin API for student management
  - List students
  - Update student selections

### Database
- **`db/schema.ts:students` table**
  - Stores student profile records
  - Fields: code, data (JSON), hanakotaba, flowers
  - Primary key: code (e.g., "K01", "K02", ..., "K60")

## Student Data Structure

### Student Record
```javascript
{
  code: "K01",                           // Student ID (K01-K60)
  name: "Student Name",                 // Display name
  booth: "A-1",                          // Physical booth location
  selections: {
    motivation: "inquiry",               // 8 options
    interest: "people",                  // 5 options
    action: "intuitive",                 // 5 options
    quality: "ideas"                     // 6 options
  },
  selectionsTemporary: false             // Flag for demo data
}
```

### Valid Selections

#### Motivation (Primary Driver)
- `inquiry` - Exploration/research driven
- `expression` - Creative expression
- `emotion` - Emotional impact
- `change` - Transformation focused
- `empathy` - Understanding others
- `creation` - Building/making
- `contribution` - Helping/supporting
- `aspiration` - Inspired by role models

#### Interest (Primary Focus)
- `people` - People & emotions
- `aesthetics` - Form & beauty
- `technology` - Systems & structure
- `story` - History & context
- `future` - Change & possibility

#### Action (Thinking/Work Style)
- `intuitive` - Trust instincts
- `dialogue` - Seek input from others
- `analytical` - Data-driven
- `observant` - Careful consideration
- `structured` - Planning focused

#### Quality (Strength/Trait)
- `ideas` - Innovation/challenge
- `insight` - Flexibility/adaptability
- `design` - Reliability/integrity
- `expression` - Continuation/consistency
- `realization` - Empathy/connection
- `refinement` - Leadership/guidance

## Matching Algorithm

### `secondChapterCandidates(selections, students, includeTemporary, random)`

**Input:**
- `selections` - Visitor's quiz answers (validation required)
- `students` - Array of Student objects
- `includeTemporary` - Include demo data (default: false)
- `random` - RNG function (default: Math.random)

**Output:**
- Array of matched students (up to 3), sorted by affinity

**Algorithm:**
1. Filter students with valid selections
2. Score each student by:
   - Shared motivation with visitor (+1 point)
   - Shared interest with visitor (+1 point)
   - Generate reason for match (affinity or quality)
3. Group students by action + quality pattern (reduce duplicates)
4. Select one representative from each pattern
5. Collect combinations up to 3 students
6. Maximize total score, then maximize diversity

**Example:**
```javascript
const visitors = { 
  motivation: "inquiry", 
  interest: "people", 
  action: "intuitive", 
  quality: "ideas" 
};

const candidates = secondChapterCandidates(
  visitors,
  studentList,
  false,  // Don't include temporary
  Math.random
);
// Returns: [
//   { studentCode, studentName, selections, temporary, reason, profileIntroduction },
//   { ... },
//   { ... }
// ]
```

## API Contracts

### Student Admin APIs

#### List All Students
```
GET /api/admin/students
Headers: X-Student-Admin-Password: [PASSWORD]

Response (200):
{
  "students": [
    {
      "code": "K01",
      "name": "Student Name",
      "booth": "A-1",
      "selections": { ... },
      "selectionsTemporary": false
    },
    ...
  ]
}

Error (401):
{
  "error": "スタッフ用パスワードを確認してください。"
}

Error (503):
{
  "error": "Set a staff password of at least 16 characters..."
}
```

#### Update Student Selections
```
PATCH /api/admin/students/[code]
Headers: 
  X-Student-Admin-Password: [PASSWORD]
  Content-Type: application/json

Body:
{
  "selections": {
    "motivation": "inquiry",
    "interest": "people",
    "action": "intuitive",
    "quality": "ideas"
  }
}

Response (200):
{
  "student": {
    "code": "K01",
    "name": "Student Name",
    "booth": "A-1",
    "selections": { ... },
    "selectionsTemporary": false
  }
}

Error (400):
{
  "error": "4つのカテゴリから1つずつ選んでください。"
}

Error (401):
{
  "error": "スタッフ用パスワードを確認してください。"
}

Error (404):
{
  "error": "学生IDが見つかりません。"
}
```

### Visitor Integration APIs

#### Get Student Matches for Visitor
```
GET /api/visits/[visitorCode]/second-chapter
Response: Array of matched students (see secondChapterCandidates output)
```

#### Generate Second Chapter Content
```
POST /api/visits/[visitorCode]/second-chapter
Body: (depends on implementation)
Response: Generated content
```

## Dependencies

### Internal Dependencies (This System Only)
- `lib/student-profiles.mjs` - Category & validation
- `lib/story-data.mjs` - Shared with Visitor system (read-only)
- `lib/student-admin.ts` - Admin API logic
- `lib/visits-server.ts` - Visitor data access
- `lib/supabase.ts` - Database access
- `lib/connector-contract.mts` - Type definitions

### External Dependencies
- Database: `db/schema.ts:students` table
- Visitor System (read-only):
  - Reads: `/api/visits/[code]` to get visitor selections
  - Requires: Valid visitor code
- APIs: Requires `/api/admin/students/*` endpoints

## Data Flow

### Student Admin Workflow
```
Admin Panel (app/admin/students/)
  ↓
Admin API (app/api/admin/students/)
  ↓
Validation (student-admin.ts)
  ↓
Database (students table)
  ↓
Supabase Update
```

### Second Chapter Matching Workflow
```
Visitor ID (from previous step)
  ↓
Fetch Visitor Selections
  ↓
Fetch All Valid Students
  ↓
secondChapterCandidates() - Matching Algorithm
  ↓
Return 1-3 Matched Students
  ↓
Display Student Info (StudentBooths component)
```

## Important Notes

⚠️ **Dependencies on Other Systems:**
- Requires Visitor ID system for visitor selections
- Reads from Visitor ID API (`/api/visits/[code]`)

✅ **Independent Aspects:**
- Student CRUD operations (fully separate)
- Matching algorithm (pure function)
- Admin management (separate from visitor system)

🔒 **Security:**
- Admin endpoints require password header
- Password validation is constant-time (timing attack resistant)
- Admin password must be ≥16 characters

## Testing

### Manual Test Flow
1. Create student with known selections
2. Create visitor with compatible selections
3. Verify matching algorithm returns expected student
4. Update student selections
5. Verify matching changes

### Key Test Cases
- [ ] Valid selections accepted, invalid rejected
- [ ] Matching algorithm returns 1-3 students
- [ ] Score calculation correct (affinity+reasons)
- [ ] Admin password validation works
- [ ] Multiple students with same action/quality pattern → 1 selected
- [ ] Temporary students included/excluded correctly
- [ ] RNG randomization works as expected

### Sample Test Data
```javascript
// Student with common qualities
const student = {
  code: "K01",
  name: "Test Student",
  booth: "Demo",
  selections: {
    motivation: "inquiry",
    interest: "people",
    action: "intuitive",
    quality: "ideas"
  }
};

// Visitor with high affinity
const visitor = {
  motivation: "inquiry",    // ✓ Match!
  interest: "people",       // ✓ Match!
  action: "dialogue",       // Different
  quality: "ideas"
};

// Expected: 1 match (2 affinity points)
```

## Related Systems (Separate)

- **Visitor ID System** - See `README-VISITOR-ID.md`
  - Creates unique visitor IDs
  - Independent system
  - This system reads visitor data (read-only)

## Architecture Diagram

```
┌──────────────────────────────────────────────────────────────┐
│          STUDENT ID & SECOND CHAPTER SYSTEM                  │
│           (Integrates with Visitor ID System)                │
├──────────────────────────────────────────────────────────────┤
│                                                               │
│  Admin Layer:                                                │
│  ┌────────────────────────────────────────────────────────┐  │
│  │  Admin UI (app/admin/students/)                        │  │
│  │  - List students                                       │  │
│  │  - Edit selections                                     │  │
│  └────────────────────────────────────────────────────────┘  │
│                           ↓                                   │
│  Frontend Layer:                                             │
│  ┌────────────────────────────────────────────────────────┐  │
│  │  Second Chapter Component (app/second-chapter.tsx)     │  │
│  │  StudentBooths Component (experience-parts.tsx)        │  │
│  │  - Display matched student                             │  │
│  │  - Show poetry/flowers                                 │  │
│  └────────────────────────────────────────────────────────┘  │
│                           ↓                                   │
│  Business Logic:                                             │
│  ┌────────────────────────────────────────────────────────┐  │
│  │  secondChapterCandidates() - Matching Algorithm         │  │
│  │  student-profiles.mjs - Category Definitions           │  │
│  │  student-admin.ts - Admin Logic                        │  │
│  └────────────────────────────────────────────────────────┘  │
│                           ↓                                   │
│  API Layer:                                                  │
│  ┌────────────────────────────────────────────────────────┐  │
│  │  GET /api/admin/students - List students               │  │
│  │  PATCH /api/admin/students/[code] - Update student     │  │
│  │  GET /api/visits/[code]/second-chapter - Get matches   │  │
│  └────────────────────────────────────────────────────────┘  │
│                           ↓                                   │
│  Data Layer:                                                 │
│  ┌────────────────────────────────────────────────────────┐  │
│  │  Database: students table (db/schema.ts)                │  │
│  │  Visitor Data (read-only from visits table)             │  │
│  └────────────────────────────────────────────────────────┘  │
│                                                               │
│  External Integration (Read-Only):                           │
│  ┌────────────────────────────────────────────────────────┐  │
│  │  Visitor ID System                                     │  │
│  │  - Reads visitor selections (/api/visits/[code])       │  │
│  │  - Uses for matching algorithm                         │  │
│  └────────────────────────────────────────────────────────┘  │
│                                                               │
└──────────────────────────────────────────────────────────────┘
```

## For the Next Engineer

This system is **ready for independent development**.

Before handing off to another engineer:
1. ✅ Verify student database is populated with real data
2. ✅ Confirm matching algorithm produces expected results
3. ✅ Test admin API with valid credentials
4. ✅ Document student code range (K01-K60)
5. ✅ Provide admin password for testing
6. ✅ Explain integration points with visitor system
7. ✅ Document any environment variables needed

## Configuration

### Environment Variables Needed
- `STUDENT_ADMIN_PASSWORD` - Staff password (≥16 chars)
- Database credentials (Supabase or similar)

### Database Setup
- `students` table must exist with schema
- Student records must have valid selections
- Recommend 10-60 students for good matching

---

**Last Updated:** 2026-12-08
**Status:** Independent & Ready for Handoff
