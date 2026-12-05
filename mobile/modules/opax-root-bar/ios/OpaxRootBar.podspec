require 'rubygems/version'

sdk_version = `xcrun --sdk iphoneos --show-sdk-version 2>/dev/null`.strip
vertical_bars = !sdk_version.empty? && Gem::Version.new(sdk_version) >= Gem::Version.new('27.1')
bar_minimization = !sdk_version.empty? && Gem::Version.new(sdk_version) >= Gem::Version.new('27.0')
conditions = ['$(inherited)']
conditions << 'OPAX_VERTICAL_BARS' if vertical_bars
conditions << 'OPAX_BAR_MINIMIZATION' if bar_minimization

Pod::Spec.new do |s|
  s.name = 'OpaxRootBar'
  s.version = '0.1.0'
  s.summary = 'Native scroll-driven navigation chrome'
  s.description = 'UIKit bar backing, vertical-edge traits and synchronized scroll-driven fades. No network requests.'
  s.license = 'AGPL-3.0-only'
  s.author = 'OPAX contributors'
  s.homepage = 'https://github.com/jaketracey/opax'
  s.platforms = { :ios => '18.4' }
  s.swift_version = '5.9'
  s.source = { git: 'https://github.com/jaketracey/opax.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.{swift,h,hpp,mm}'
  s.public_header_files = 'OpaxScrollBarDirection.h', 'OpaxScrollBarVisibilityGuard.h'
  s.frameworks = 'UIKit', 'GameController'
  s.libraries = 'c++'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'CLANG_CXX_LANGUAGE_STANDARD' => 'c++17',
    'SWIFT_COMPILATION_MODE' => 'wholemodule',
    'SWIFT_ACTIVE_COMPILATION_CONDITIONS' => conditions.join(' ')
  }
end
