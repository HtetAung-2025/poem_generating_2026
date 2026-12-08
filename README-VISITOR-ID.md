# Folder ID (Visitor ID) System

## Overview

The Folder ID system creates unique visitor IDs through an interactive personality quiz. This system is **independent** and can be maintained separately from the Student ID system.

## Key Components

### Frontend Components
- **`app/experience-parts.tsx:Entrance`** - Main quiz UI component
  - Handles quiz flow (questions → selections → ID creation)
  - Calls visitor creation API
  - Shows QR code and pass receipt

### Backend Logic
- **`app/id-quiz.ts`** - Quiz questions and answers
  - 4 categories: motivation, interest, action, quality
  - Progressive branching flow

### API
- **`app/api/visits/route.ts`** - `POST` create new visitor ID
  - Input: selections (quiz answers), name, requestKey
  - Output: Visit object with code, hanakotaba, flowers

### Database
- **`db/schema.ts:visits` table**
  - Stores visitor ID records
  - Fields: id, code, creationKey, selections, visitorName, hanakotaba, flowers, revision

## Quiz Flow

```
Entrance → Motivation Questions → Interest Questions → Action Questions → Quality Questions → Review → Create Visitor ID
```

## API Contract

### Create Visitor ID
```
POST /api/visits
Content-Type: application/json

{
  "selections": {
    "motivation": "inquiry",      // One of: inquiry, expression, emotion, change, empathy, creation, contribution, aspiration
    "interest": "people",          // One of: people, aesthetics, technology, story, future
    "action": "intuitive",         // One of: intuitive, dialogue, analytical, observant, structured
    "quality": "ideas"             // One of: ideas, refinement, insight, realization, design, expression
  },
  "name": "来場者",                // Visitor name (optional, default: "来場者")
  "requestKey": "uuid-string"      // For idempotency
}

Response (200):
{
  "visit": {
    "id": "uuid",
    "code": "ABC123...",           // Public visitor ID code
    "selections": { ... },
    "visitorName": "来場者",
    "hanakotaba": "花言葉text",
    "flowers": "flower names json"
  }
}

Error (400/409):
{
  "error": "Error message"
}
```

### Get Visitor Data
```
GET /api/visits/[code]

Response (200):
{
  "visit": {
    "id": "uuid",
    "code": "ABC123...",
    "selections": { ... },
    "visitorName": "来場者",
    "hanakotaba": "花言葉text",
    "flowers": "flower names json"
  }
}

Error (404):
{
  "error": "来場者IDが見つかりません。"
}
```

## Dependencies

### Internal Dependencies (This System Only)
- `app/id-quiz.ts` - Quiz definition
- `lib/story-data.mjs` - Visitor category definitions
- `app/client.ts` - API client helper
- `app/scanning.tsx` - QR code display
- `app/visual.tsx` - Visual components (flowers, IdFigure)
- `lib/flower-backfill.mjs` - Flower assignment
- `lib/visitor-qr.mjs` - QR code generation

### External Dependencies
- Database: `db/schema.ts:visits` table
- API: Requires `/api/visits` endpoint

## Independent Data Flow

```
Quiz (id-quiz.ts)
  ↓
Selections validation (story-data.mjs)
  ↓
Visitor creation (app/client.ts → /api/visits)
  ↓
Hanakotaba + Flowers assignment (flower-backfill.mjs)
  ↓
QR Code generation (visitor-qr.mjs)
  ↓
Display Pass Receipt
```

## Important Notes

⚠️ **This system does NOT depend on:**
- Student profiles (`student-profiles.mjs`)
- Student matching (`second-chapter.mjs`)
- Student admin system
- 第二章 (Second Chapter) system

✅ **This system IS completely independent:**
- Can be deployed separately
- Can be tested independently
- Can be maintained by a different team
- Uses only visitor-specific logic

## Testing

### Manual Test Flow
1. Start quiz → Select all options
2. Verify QR code generates
3. Verify visitor ID code is created
4. Verify hanakotaba + flowers are assigned
5. Scan QR code and verify data loads

### Key Test Cases
- [ ] All quiz paths complete successfully
- [ ] Name input works with various characters
- [ ] Duplicate creation (same requestKey) is idempotent
- [ ] Invalid selections rejected
- [ ] QR code decodes to correct visitor view

## Related Systems (Separate)

- **Student ID System** - See `README-STUDENT-ID.md`
  - Student profile management
  - Student creation API
  - Independent system for student IDs
  
- **Second Chapter (第二章) System** - See `README-STUDENT-ID.md`
  - Matches visitors to students
  - Generates poetry
  - Requires both Visitor ID and Student ID

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                    VISITOR ID SYSTEM                        │
│                   (This Independent System)                 │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  Frontend Layer:                                            │
│  ┌────────────────────────────────────────────────────┐   │
│  │  Entrance Component (experience-parts.tsx)         │   │
│  │  - Quiz Flow                                       │   │
│  │  - QR Code Display                                 │   │
│  │  - Pass Receipt                                    │   │
│  └────────────────────────────────────────────────────┘   │
│                           ↓                                 │
│  Business Logic:                                           │
│  ┌────────────────────────────────────────────────────┐   │
│  │  id-quiz.ts - Quiz Questions & Flow                │   │
│  │  story-data.mjs - Category Definitions             │   │
│  │  flower-backfill.mjs - Flower Assignment           │   │
│  │  visitor-qr.mjs - QR Code Generation               │   │
│  └────────────────────────────────────────────────────┘   │
│                           ↓                                 │
│  API Layer:                                                │
│  ┌────────────────────────────────────────────────────┐   │
│  │  POST /api/visits - Create Visitor ID               │   │
│  │  GET /api/visits/[code] - Get Visitor Data          │   │
│  └────────────────────────────────────────────────────┘   │
│                           ↓                                 │
│  Data Layer:                                               │
│  ┌────────────────────────────────────────────────────┐   │
│  │  Database: visits table (db/schema.ts)              │   │
│  └────────────────────────────────────────────────────┘   │
│                                                              │
└─────────────────────────────────────────────────────────────┘
              (Does NOT connect to Student System)
```

## For the Next Engineer

This system is **ready for independent development**. 

Before handing off to another engineer:
1. ✅ Verify no imports of `student-profiles.mjs` in this path
2. ✅ Confirm API endpoints work in isolation
3. ✅ Test quiz flow end-to-end
4. ✅ Document any environment variables needed
5. ✅ Provide sample test data

---

**Last Updated:** 2026-12-08
**Status:** Independent & Ready for Handoff
