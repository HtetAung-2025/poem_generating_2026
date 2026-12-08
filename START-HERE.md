# System Separation - START HERE 👋

## What Just Happened?

Your codebase's **Folder ID (Visitor ID)** and **Student ID (第二章)** systems have been formally separated and documented for handoff to different engineers.

## 🎯 Quick Navigation

### I'm the Project Lead
👉 **[HANDOFF-GUIDE.md](HANDOFF-GUIDE.md)** - Everything you need to know about assigning this work

**Key Points:**
- Systems are already logically independent
- No code changes needed
- Clear handoff packages defined
- Ready to assign engineers now

### I'm Assigned to Visitor ID (Folder ID) System
👉 **[README-VISITOR-ID.md](README-VISITOR-ID.md)** - Your complete system guide
👉 **[TESTING-VISITOR-ID.md](TESTING-VISITOR-ID.md)** - How to test your system

**What You Own:**
- Quiz questions (`app/id-quiz.ts`)
- Visitor ID creation (`Entrance` component)
- API: `/api/visits` endpoints
- Hanakotaba + flower assignment

**Key Facts:**
✅ Completely independent
✅ No Student system dependencies
✅ Ready for immediate handoff

### I'm Assigned to Student ID & 第二章 System
👉 **[README-STUDENT-ID.md](README-STUDENT-ID.md)** - Your complete system guide
👉 **[TESTING-STUDENT-ID.md](TESTING-STUDENT-ID.md)** - How to test your system

**What You Own:**
- Student profile management
- Student matching algorithm
- Admin API for student management
- 第二章 experience
- `/api/admin/students` endpoints

**Key Facts:**
✅ Independent system
✅ Reads visitor data via API (one-way)
✅ Clear separation boundary
✅ Ready for immediate handoff

### I Want to Understand Everything
1. Start with **[SEPARATION-SUMMARY.md](SEPARATION-SUMMARY.md)** (5 min read)
2. Then read the system-specific README for areas of interest
3. Check testing docs if you need implementation details

---

## 📋 Documentation Overview

| Document | Size | Audience | Purpose |
|----------|------|----------|---------|
| **[SEPARATION-SUMMARY.md](SEPARATION-SUMMARY.md)** | 8 KB | Everyone | Overview of what changed and why |
| **[HANDOFF-GUIDE.md](HANDOFF-GUIDE.md)** | 9 KB | Project Lead | How to hand off to engineers |
| **[README-VISITOR-ID.md](README-VISITOR-ID.md)** | 8 KB | Visitor ID Engineer | Complete system documentation |
| **[README-STUDENT-ID.md](README-STUDENT-ID.md)** | 14 KB | Student ID Engineer | Complete system documentation |
| **[TESTING-VISITOR-ID.md](TESTING-VISITOR-ID.md)** | 9 KB | QA / Developer | Test scenarios & cases |
| **[TESTING-STUDENT-ID.md](TESTING-STUDENT-ID.md)** | 15 KB | QA / Developer | Test scenarios & cases |

---

## 🚀 Next Steps by Role

### Project Lead
1. Read [HANDOFF-GUIDE.md](HANDOFF-GUIDE.md)
2. Identify which engineer gets which system
3. Share the appropriate README with each engineer
4. Provide database credentials and admin password
5. Set up initial sync meetings

### Visitor ID Engineer
1. Read [README-VISITOR-ID.md](README-VISITOR-ID.md) completely
2. Review [TESTING-VISITOR-ID.md](TESTING-VISITOR-ID.md)
3. Run manual test flow (5-10 minutes)
4. Check that API endpoints work
5. No coordination needed with other team

### Student ID Engineer
1. Read [README-STUDENT-ID.md](README-STUDENT-ID.md) completely
2. Review [TESTING-STUDENT-ID.md](TESTING-STUDENT-ID.md)
3. Set up student database with real data
4. Run admin panel tests
5. Test matching with real visitor data
6. Coordinate with Visitor ID engineer on API contracts

### QA / Tester
1. Read [TESTING-VISITOR-ID.md](TESTING-VISITOR-ID.md) for Visitor system
2. Read [TESTING-STUDENT-ID.md](TESTING-STUDENT-ID.md) for Student system
3. Run test scenarios before handoff
4. Verify all tests pass
5. Check documentation accuracy

---

## ✅ Verification Checklist

### Before Handoff (Project Lead)
- [ ] Read HANDOFF-GUIDE.md completely
- [ ] Assigned Visitor ID engineer
- [ ] Assigned Student ID engineer
- [ ] Shared README-VISITOR-ID.md with Visitor team
- [ ] Shared README-STUDENT-ID.md with Student team
- [ ] Shared TESTING-*.md files
- [ ] Provided database credentials
- [ ] Provided admin password (≥16 chars)
- [ ] Set first sync meeting

### Visitor ID Engineer Before Starting
- [ ] Read README-VISITOR-ID.md
- [ ] Review TESTING-VISITOR-ID.md
- [ ] Quiz system works in browser
- [ ] API endpoints respond correctly
- [ ] No dependency on Student system

### Student ID Engineer Before Starting
- [ ] Read README-STUDENT-ID.md
- [ ] Review TESTING-STUDENT-ID.md
- [ ] Student database populated
- [ ] Admin API authenticates
- [ ] Matching algorithm produces results
- [ ] Visitor data can be read (read-only)

---

## 🏗️ System Architecture Overview

```
Your Application
├── VISITOR ID SYSTEM ✅
│   ├── Quiz (id-quiz.ts)
│   ├── ID Creation (Entrance component)
│   ├── QR Code Generation
│   ├── Hanakotaba + Flowers
│   └── API: /api/visits
│
└── STUDENT ID SYSTEM ✅
    ├── Student Profiles
    ├── Matching Algorithm
    ├── Admin Management
    ├── 第二章 Experience
    └── API: /api/admin/students
    
Integration: Student system reads Visitor data (read-only)
```

---

## 🔗 Key Files

**Don't edit these without coordination:**
- `db/schema.ts` - Database schema (both systems)
- `lib/story-data.mjs` - Shared category definitions
- `app/experience-parts.tsx` - Contains both systems' components

**You own these (don't touch without permission):**
- **If Visitor ID Engineer:** `app/id-quiz.ts`, Entrance component, `/api/visits` endpoints
- **If Student ID Engineer:** `lib/student-profiles.mjs`, `lib/second-chapter.mjs`, `/api/admin/students` endpoints

---

## ❓ Common Questions

**Q: Can I modify the other system's code?**
A: No. Work only on your assigned system. If you need something from the other system, it should be an API endpoint, not direct code modification.

**Q: What if the systems need to share something?**
A: Define an API contract in the README and have both teams agree before implementing.

**Q: How do I test my system independently?**
A: See TESTING-VISITOR-ID.md or TESTING-STUDENT-ID.md for comprehensive test scenarios.

**Q: When should I coordinate with the other team?**
A: Only when:
- Testing integration between systems
- Changing API contracts
- Database schema modifications
- Weekly status sync

**Q: What's the difference between Visitor ID and Student ID?**
A: 
- **Visitor ID:** Created when guests take the quiz (Folder ID)
- **Student ID:** Pre-existing student profiles (K01-K60)
- They are matched in the Second Chapter experience

---

## 📞 Support

If you have questions about:
- **Your System:** Refer to your README-*.md file
- **Testing:** Refer to your TESTING-*.md file
- **Handoff Process:** Refer to HANDOFF-GUIDE.md
- **Architecture:** Refer to SEPARATION-SUMMARY.md

---

## ⏱️ Time Estimates

| Task | Time |
|------|------|
| Read all documentation | 1-2 hours |
| Set up environment | 30 min |
| Run manual tests | 30 min |
| Integration testing | 1 hour |
| **Total Setup** | **~3 hours** |

---

## 🎓 Learning Path

### Beginner
1. SEPARATION-SUMMARY.md (5 min)
2. Your system's README (20 min)
3. Run manual tests from TESTING (30 min)

### Intermediate
1. Full README for both systems (1 hour)
2. HANDOFF-GUIDE.md integration section (20 min)
3. Run all test cases (1 hour)

### Advanced
1. All documentation (2 hours)
2. Code review of related files (1 hour)
3. Design review meeting (1 hour)

---

## 🚦 Status Summary

✅ **Visitor ID System** - Independent & Ready
✅ **Student ID System** - Independent & Ready
✅ **Documentation** - Complete
✅ **API Contracts** - Defined
✅ **Testing** - Comprehensive
✅ **Ready for Handoff** - YES

---

**Last Updated:** 2026-12-08
**Next Step:** Choose your role above and read the appropriate README 👆
