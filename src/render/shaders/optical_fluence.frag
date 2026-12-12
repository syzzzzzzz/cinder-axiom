#version 300 es
precision highp float;
flat in vec4 packet;
out vec4 outPixel;
void main(){outPixel=packet;}
