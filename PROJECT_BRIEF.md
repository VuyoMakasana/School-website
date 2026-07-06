# School Management Platform Vision & Project Brief

I want to transform my current school website into a modern, premium School Management Platform that feels like professional software used by top private schools. The goal is not simply to redesign the website but to completely improve how the school interacts with prospective learners, current learners, parents, teachers, and administrators.

The platform should immediately give visitors confidence that the school is organized, professional, secure, and technologically advanced. When a parent or learner visits the website, the experience should feel modern, trustworthy, and extremely easy to use. The interface should be clean, elegant, responsive, and simple enough that even someone with very little technical knowledge can complete every task without confusion.

and remove all the existing emojis in the entire project.
## Project Vision

I want this platform to become the school's digital ecosystem.

Instead of having only a website, the school should have one complete platform that manages admissions, communication, payments, homework, announcements, and user portals.

The platform should be designed in a way that it can grow over many years without needing to be rebuilt.

The architecture must be scalable, maintainable, secure, and production-ready.

Everything should follow software engineering best practices.

---

# Overall User Experience

The most important priority is simplicity.

Every page should answer these questions for the user:

* What am I doing?
* What should I do next?
* How do I complete this process?
* How do I go back if I made a mistake?

No page should ever feel confusing or overwhelming.

The design should be clean, premium, modern, mobile-friendly, and accessible.

I want parents and learners to feel comfortable using the platform even if they have never used an online system before.

---

# Public Website

The public website should remain informative while looking modern and professional.

It should include:

* Home
* About
* Academics
* Admissions
* Contact
* Gallery
* News & Events
* Apply Now

The landing page should immediately communicate professionalism and build trust.

Parents should quickly understand what the school offers and how to apply.

---

# Admissions System

The admissions process should be transformed into a guided, step-by-step experience.

Instead of presenting one very long form, divide the application into simple stages.

## Step 1 — Student Information

Collect:

* Full name
* Date of birth
* Gender
* Current school
* Grade applying for
* Subjects needing assistance
* Medical information
* Emergency information

When the learner chooses a grade, the system should automatically display only the subjects available for that grade.

For example:

Grade 5

* Mathematics
* English
* Natural Sciences
* Afrikaans

Grade 12

* Mathematics
* Physical Sciences
* Accounting
* Business Studies
* History
* Life Sciences

The learner should simply select the subjects they need help with.

---

## Step 2 — Parent Information

Collect:

* Parent name
* Parent surname
* Phone number
* Email
* Address
* Occupation
* Relationship to learner
* Emergency contact

---

## Step 3 — Upload Documents

Upload required documents such as:

* Learner ID
* Parent ID
* Previous school reports
* Other required documents

The upload process should be simple using drag-and-drop or a clear file picker.

---

## Step 4 — Review

Before submitting, display a summary of all entered information.

Allow parents to edit any section before continuing.

---

## Step 5 — Registration Payment

Parents pay the registration fee through Paystack.

The payment process should be fully integrated into the application flow.

If payment succeeds:

* The application is automatically submitted.
* The application is automatically marked as Paid.
* A confirmation email is sent.
* A confirmation SMS is sent.

If the school also accepts EFT payments, parents should have the option to upload a Proof of Payment. Admins can then approve or reject the payment manually.

The website itself must NEVER store card numbers, CVV codes, or expiry dates. Those must remain securely managed by Paystack. The application should only store payment references or tokens where appropriate.

---

# Parent Portal

Once the learner is accepted, parents should have their own secure portal.

The parent dashboard should include:

* Child information
* Fee status
* Payment history
* Homework
* Announcements
* School events
* Notifications
* Profile
* Emergency contacts

The dashboard should be clean, easy to navigate, and understandable without technical knowledge.

---

# Student Portal

Learners should have their own portal with only the information relevant to them.

The portal should include:

* Homework
* Homework corrections (Memo PDFs)
* Subjects
* Announcements
* School events
* Calendar
* Downloads
* Personal profile

Nothing unnecessary should be shown.

---

# Teacher Portal

Teachers should be able to manage academic content easily.

Teachers should be able to:

* Upload homework
* Upload memo PDFs
* Create announcements
* Create events
* Manage subjects

Uploading homework should be as easy as uploading a file to Google Drive.

---

# Admin Portal

The admin dashboard should become the central management system for the school.

It should include:

* Dashboard
* Admissions
* Students
* Parents
* Teachers
* Subjects
* Homework
* Payments
* Announcements
* Events
* Reports
* Users
* Roles
* Settings
* Audit Logs

When reviewing applications, admins should immediately see:

* Student information
* Parent information
* Uploaded documents
* Payment status
* Subjects selected
* Application timeline
* Admin notes

Applications should move through clear statuses such as:

Pending

Paid

Waiting for Proof of Payment

Approved

Rejected

Archived

---

# Homework System

Teachers should upload homework by selecting:

* Grade
* Subject
* PDF

Students should automatically receive a notification.

Teachers should later upload correction memos using the same workflow.

Students should automatically receive notifications when corrections become available.

---

# Announcements

The school should be able to create announcements targeted to:

* Entire school
* Specific grades
* Specific subjects
* Specific classes

Examples include:

* Winter classes
* Mathematics camp
* Exam timetable
* Sports day
* School closure
* Parent meeting

Only the relevant users should receive the notification.

---

# Events

Teachers and administrators should be able to create events by specifying:

* Title
* Description
* Date
* Time
* Audience
* Attachments

Relevant parents and learners should receive notifications.

---

# Notifications

Use:

* SMSPortal for SMS
* Resend for Email

Notifications should include:

* Application received
* Application approved
* Homework available
* Homework correction uploaded
* Event reminder
* Fee reminder
* New announcement

SMS messages should contain concise information and, where appropriate, a secure link back to the portal instead of sending documents directly.

---

# Monthly School Fee Reminders

Five days before the monthly fee is due:

* Run a scheduled background job.
* Identify parents with upcoming payments.
* Send SMS reminders through SMSPortal.
* Send email reminders through Resend.

Automatic recurring payments should only be implemented if Paystack supports secure recurring billing with explicit customer authorization and applicable legal requirements are met. The application must never store payment card information itself.

---

# Security

Security is a top priority.

The platform will store sensitive information belonging to learners and parents.

Implement:

* Password hashing using bcrypt
* Secure authentication
* Role-based access control
* HTTPS
* JWT authentication
* Input validation
* SQL injection protection
* XSS protection
* Secure file uploads
* Private document storage
* Audit logging
* Daily encrypted backups

No sensitive information should ever be exposed publicly.

---

# Performance & Scalability

The platform should comfortably support:

* More than 1,000 learners
* More than 1,000 parents
* Hundreds of teachers
* Thousands of homework files
* Thousands of announcements
* Thousands of payments

Use efficient database design, indexing, pagination, and optimized queries.

The architecture should allow the platform to continue growing without major redesigns.

---

# Privacy & Legal

Include complete pages for:

* Privacy Policy
* Terms & Conditions
* Cookie Policy
* Acceptable Use Policy

Clearly explain:

* What information is collected.
* Why it is collected.
* How it is protected.
* Who can access it.
* How payment information is handled.
* User rights regarding their personal information.

---

# Technology Stack

I want to build this platform using technologies that are modern, reliable, secure, and suitable for long-term growth.

Frontend

* HTML5
* CSS3
* JavaScript (ES6+)
* Tailwind CSS

Backend

* Node.js
* Express.js

Database

* PostgreSQL hosted on Supabase

ORM

* Prisma

Authentication

* JWT
* Refresh Tokens
* bcrypt

Payments

* Paystack

Email

* Resend

SMS

* SMSPortal

File Storage

* Supabase Storage

Validation

* Zod

Logging

* Pino or Winston

Background Jobs

* node-cron

Deployment

* Docker
* Nginx
* HTTPS

---

# Development Approach

Do not immediately start coding.

First:

1. Analyze the existing project.
2. Review the current architecture.
3. Identify what should be kept and what should be improved.
4. Design the complete system architecture.
5. Design the database.
6. Design the API.
7. Design user flows.
8. Design security.
9. Present the proposed architecture for approval.

Only after the architecture has been reviewed and approved should implementation begin.

Build the platform in phases, testing each module thoroughly before proceeding to the next one. Every decision should prioritize simplicity, security, maintainability, scalability, and an excellent user experience for learners, parents, teachers, and administrators.