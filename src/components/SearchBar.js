export default function SearchBar({ value, onChange, dark = false }) {
  return (
    <div className="w-full py-2 mx-auto">
      <input
        type="text"
        placeholder="🔍 Buscar sensor..."
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full p-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm sm:text-base ${
          dark ? "border-gray-600 bg-gray-900 text-white placeholder:text-gray-400" : "border-gray-300"
        }`}
      />
    </div>
  );
}
