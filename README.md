# Real Estate & Property Dealership Management System

## Project Overview
A web-based Real Estate Management System developed to manage properties, clients, employees, inquiries, deals, payments, and commissions.

## Technologies Used
- Frontend: HTML, CSS, JavaScript
- Backend: Node.js and Express.js
- Database: MySQL
- MySQL Connection: mysql2

## Main Features
- Dashboard with statistics
- Property management
- Client management
- Employee management
- Deal management
- Inquiry management
- Payment management
- Commission management
- Add, Edit, and Delete operations
- Data validation and database integration

## Project Structure
- `frontend/` – Website interface
- `backend/` – Server and API
- `database/` – Database files

## Student Information
**Name:** Mohib Ali Khan  
**Registration No:** B24F0144DS016  
**Program:** BS Data Science  
**University:** Pak-Austria Fachhochschule Institute of Applied Sciences and Technology (PAF-IAST)

## Important
This project uses MySQL and a Node.js backend. GitHub Pages alone cannot run the complete application.



## Accounts
- Anyone can sign up at `/signup` and log in at `/login`. All signed-in users share the same records.
- The main admin logs in with the `APP_USERNAME` and `APP_PASSWORD` variables.
- Admins manage accounts at `/users`.
- Accounts are stored in `app_users` (passwords hashed with scrypt) and logins in `app_sessions`. Both tables are created automatically on startup.
