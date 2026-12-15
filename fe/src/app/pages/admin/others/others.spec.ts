import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { Others } from './others';

describe('Others', () => {
  let component: Others;
  let fixture: ComponentFixture<Others>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Others],
      providers: [provideHttpClient(), provideRouter([])],
    }).compileComponents();
    fixture = TestBed.createComponent(Others);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
