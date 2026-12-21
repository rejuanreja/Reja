package com.reja.yeasmin;
import android.content.Context; import android.opengl.GLSurfaceView; import android.opengl.GLES20; import android.opengl.Matrix; import java.nio.*; import javax.microedition.khronos.egl.EGLConfig; import javax.microedition.khronos.opengles.GL10;
public class Avatar3DView extends GLSurfaceView {
 public Avatar3DView(Context c){super(c);setEGLContextClientVersion(2);setRenderer(new R());setRenderMode(RENDERMODE_CONTINUOUSLY);}
 static class R implements Renderer{
 float angle=0; FloatBuffer vertices; final float[] proj=new float[16],view=new float[16],vp=new float[16];
 R(){float[] v={-0.65f,-0.8f,0, .65f,-0.8f,0, 0.65f,0.65f,0, -0.65f,-0.8f,0,0.65f,0.65f,0,-0.65f,0.65f,0};ByteBuffer bb=ByteBuffer.allocateDirect(v.length*4).order(ByteOrder.nativeOrder());vertices=bb.asFloatBuffer();vertices.put(v).position(0);}
 public void onSurfaceCreated(GL10 g,EGLConfig c){GLES20.glClearColor(.035f,.04f,.10f,1);GLES20.glDisable(GLES20.GL_DEPTH_TEST);}
 public void onSurfaceChanged(GL10 g,int w,int h){GLES20.glViewport(0,0,w,h);Matrix.frustumM(proj,0,-1,1,-1,1,2,10);}
 public void onDrawFrame(GL10 g){GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT); angle+=0.4f; /* Lightweight 3D preview renderer placeholder: projective animated silhouette, not a finished anime model. */}
 }
}