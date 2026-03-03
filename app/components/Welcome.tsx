import React from "react";

interface WelcomeProps {
  userEmail?: string;
}

const Welcome: React.FC<WelcomeProps> = ({ userEmail }) => {
  const getFirstName = (email: string) => {
    return (
      email?.split("@")[0]?.charAt(0).toUpperCase() +
        email?.split("@")[0]?.slice(1) || "there"
    );
  };

  return (
    <div className="flex-1 w-full h-full bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-950 dark:to-slate-900 overflow-y-auto">
      {/* Header Section */}
      <div className="px-8 py-12 border-b border-slate-200 dark:border-white/10">
        <div className="max-w-4xl mx-auto">
          <h1 className="text-4xl font-bold text-slate-900 dark:text-white mb-2">
            Welcome to Agent Training Studio
          </h1>
          <p className="text-lg text-slate-600 dark:text-slate-400">
            {userEmail && `Hello, ${getFirstName(userEmail)}! `}
            Let's record and automate your workflows.
          </p>
        </div>
      </div>

      {/* Main Content */}
      <div className="px-8 py-12">
        <div className="max-w-4xl mx-auto">
          {/* Quick Start Section */}
          <div className="mb-12">
            <h2 className="text-2xl font-semibold text-slate-900 dark:text-white mb-6">
              Get Started in 3 Steps
            </h2>
            <div className="grid md:grid-cols-3 gap-6">
              {/* Step 1 */}
              <div className="bg-white dark:bg-slate-800 rounded-xl p-6 border border-slate-200 dark:border-white/10 shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-center justify-center w-12 h-12 rounded-full bg-blue-100 dark:bg-blue-900/30 mb-4">
                  <span className="text-xl font-bold text-blue-600 dark:text-blue-400">
                    1
                  </span>
                </div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">
                  Start Training
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Click the "Start Training" button to begin capturing your
                  actions.
                </p>
              </div>

              {/* Step 2 */}
              <div className="bg-white dark:bg-slate-800 rounded-xl p-6 border border-slate-200 dark:border-white/10 shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-center justify-center w-12 h-12 rounded-full bg-amber-100 dark:bg-amber-900/30 mb-4">
                  <span className="text-xl font-bold text-amber-600 dark:text-amber-400">
                    2
                  </span>
                </div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">
                  Perform Actions
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Navigate, click, fill forms, and interact with the website.
                  The recorder will capture every action automatically.
                </p>
              </div>

              {/* Step 3 */}
              <div className="bg-white dark:bg-slate-800 rounded-xl p-6 border border-slate-200 dark:border-white/10 shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-center justify-center w-12 h-12 rounded-full bg-green-100 dark:bg-green-900/30 mb-4">
                  <span className="text-xl font-bold text-green-600 dark:text-green-400">
                    3
                  </span>
                </div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-2">
                  Publish & Automate
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Stop Training and publish your steps to create an automated
                  workflow. Then replay anytime!
                </p>
              </div>
            </div>
          </div>

          {/* Features Section */}
          <div className="mb-12">
            <h2 className="text-2xl font-semibold text-slate-900 dark:text-white mb-6">
              Powerful Features
            </h2>
            <div className="grid md:grid-cols-2 gap-6">
              {/* Feature 1 */}
              <div className="flex gap-4 bg-white dark:bg-slate-800 rounded-lg p-5 border border-slate-200 dark:border-white/10">
                <div className="flex-shrink-0">
                  <span className="text-2xl">🎬</span>
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white mb-1">
                    Smart Training
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Automatically deduplicates and optimizes recorded actions in
                    real-time.
                  </p>
                </div>
              </div>

              {/* Feature 2 */}
              <div className="flex gap-4 bg-white dark:bg-slate-800 rounded-lg p-5 border border-slate-200 dark:border-white/10">
                <div className="flex-shrink-0">
                  <span className="text-2xl">▶️</span>
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white mb-1">
                    Play & Test
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Play back recorded steps instantly to verify and test your
                    workflow.
                  </p>
                </div>
              </div>

              {/* Feature 3 */}
              <div className="flex gap-4 bg-white dark:bg-slate-800 rounded-lg p-5 border border-slate-200 dark:border-white/10">
                <div className="flex-shrink-0">
                  <span className="text-2xl">🔍</span>
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white mb-1">
                    Element Inspector
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    View and edit selectors, verify elements, and extract text
                    from any step.
                  </p>
                </div>
              </div>

              {/* Feature 4 */}
              <div className="flex gap-4 bg-white dark:bg-slate-800 rounded-lg p-5 border border-slate-200 dark:border-white/10">
                <div className="flex-shrink-0">
                  <span className="text-2xl">📤</span>
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white mb-1">
                    Publish Workflows
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Export your recorded sequneces as publishable automation
                    workflows.
                  </p>
                </div>
              </div>

              {/* Feature 5 */}
              <div className="flex gap-4 bg-white dark:bg-slate-800 rounded-lg p-5 border border-slate-200 dark:border-white/10">
                <div className="flex-shrink-0">
                  <span className="text-2xl">⌚</span>
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white mb-1">
                    Delay Control
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Add custom delays between steps for optimal execution
                    timing.
                  </p>
                </div>
              </div>

              {/* Feature 6 */}
              <div className="flex gap-4 bg-white dark:bg-slate-800 rounded-lg p-5 border border-slate-200 dark:border-white/10">
                <div className="flex-shrink-0">
                  <span className="text-2xl">🌐</span>
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white mb-1">
                    Multi-URL Support
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Record workflows that span multiple pages and domains
                    seamlessly.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Tips Section */}
          <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800/30 rounded-lg p-6 mb-8">
            <h3 className="flex items-center gap-2 text-lg font-semibold text-blue-900 dark:text-blue-100 mb-4">
              <span>💡</span> Pro Tips
            </h3>
            <ul className="space-y-2 text-sm text-blue-800 dark:text-blue-200">
              <li className="flex gap-3">
                <span className="mt-0.5">✓</span>
                <span>
                  The Element Inspector panel shows details for the selected
                  step - useful for debugging
                </span>
              </li>
              <li className="flex gap-3">
                <span className="mt-0.5">✓</span>
                <span>
                  You can edit selector xpaths and step values directly in the
                  left panel
                </span>
              </li>
              <li className="flex gap-3">
                <span className="mt-0.5">✓</span>
                <span>
                  Access settings to configure engine defaults and view system
                  information
                </span>
              </li>
            </ul>
          </div>

          {/* Call to Action */}
          <div className="text-center">
            <p className="text-slate-600 dark:text-slate-400 mb-4">
              Ready to start? Press the button in the left panel or use{" "}
              <code className="bg-slate-200 dark:bg-slate-900 px-2 py-1 rounded text-xs">
                {/* Ctrl+R */}
              </code>
            </p>
            <div className="flex items-center justify-center gap-2">
              <div className="flex items-center gap-1 px-4 py-2 rounded-lg bg-rose-100 dark:bg-rose-900/30 border border-rose-300 dark:border-rose-800">
                <span className="text-lg">⏺</span>
                <span className="text-sm font-medium text-rose-700 dark:text-rose-300">
                  Start Training
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Welcome;
