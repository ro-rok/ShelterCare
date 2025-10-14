export default function Footer() {
  return (
    <footer className="border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
        <div className="flex flex-col sm:flex-row justify-between items-center gap-2">
          <p className="text-sm text-gray-600 dark:text-gray-400">
            © 2025 ShelterCare. Dog Shelter Management System.
          </p>
          <div className="flex items-center gap-4 text-sm text-gray-600 dark:text-gray-400">
            <span>Created by:</span>
            <a
              href="https://github.com/ro-rok/"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
            >
              Rohan
            </a>
            <span>&</span>
            <a
              href="https://github.com/bhushanahuja29"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
            >
              Bhushan
            </a>
          </div>
        </div>
      </div>
    </footer>
  )
}
