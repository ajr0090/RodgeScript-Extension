# RodgeScript Extension v1.0.4

A Chrome Extension that records your browser interactions across page navigations and generates production-ready Java Selenium automation scripts.

## Installation (Developer Mode)

1. Download and unzip RodgeScript-Extension.zip
2. Open Chrome and navigate to chrome://extensions/
3. Enable "Developer mode" (toggle in top-right)
4. Click "Load unpacked"
5. Select the unzipped RodgeScript-Extension folder
6. The RodgeScript icon will appear in your Chrome toolbar

## Usage

1. Navigate to the website you want to automate (must be a regular http/https page)
2. Click the RodgeScript icon in the toolbar
3. Click "Start Recording"
4. Perform actions on the page -- recording continues across page reloads and navigation
5. Click "Stop Recording" when done
6. Click "Download Java Script" to save your RodgeScriptTest.java file

## Important Notes

- Recording works across page navigations and reloads -- it continues until you press Stop.
- Recording does NOT work on chrome:// pages or new tab pages.
- Action count updates live in the popup every 1.5 seconds.

## What Gets Recorded

- Clicks, text input, dropdown/select changes
- Form submissions, navigation, scrolling
- Keyboard shortcuts (Ctrl/Alt/Shift + key)
- Alert, Confirm, Prompt dialogs

## Requirements for Generated Script

- Java 11+, selenium-java 4.x, junit-jupiter 5.x, ChromeDriver
